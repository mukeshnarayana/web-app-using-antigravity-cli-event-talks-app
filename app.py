from flask import Flask, render_template, jsonify, request
import urllib.request
import xml.etree.ElementTree as ET
import re
import html
import time
import logging

app = Flask(__name__)

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}
CACHE_DURATION_SECONDS = 300  # 5 minutes cache

def clean_html_tags(html_str):
    """Remove HTML tags and convert entities to plain text for social sharing."""
    # Replace block tags with space or newline
    text = re.sub(r'<(p|br|div|li|h3|h4|h2)[^>]*>', ' ', html_str)
    # Remove all other tags
    text = re.sub(r'<[^>]+>', '', text)
    # Unescape HTML entities (e.g. &amp; -> &, &lt; -> <)
    text = html.unescape(text)
    # Replace multiple spaces/newlines with a single space
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def parse_xml_feed(xml_data):
    """Parse Atom XML and split release entries into individual updates."""
    try:
        root = ET.fromstring(xml_data)
    except Exception as e:
        logger.error(f"Failed to parse XML: {e}")
        return []

    namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
    updates = []

    for entry_el in root.findall('atom:entry', namespaces):
        title_el = entry_el.find('atom:title', namespaces)
        updated_el = entry_el.find('atom:updated', namespaces)
        link_el = entry_el.find("atom:link[@rel='alternate']", namespaces)
        if link_el is None:
            link_el = entry_el.find("atom:link", namespaces)
        content_el = entry_el.find('atom:content', namespaces)

        date_str = title_el.text.strip() if title_el is not None and title_el.text else "Unknown Date"
        updated_str = updated_el.text.strip() if updated_el is not None and updated_el.text else ""
        link_str = link_el.attrib.get('href', '').strip() if link_el is not None else ""
        content_html = content_el.text.strip() if content_el is not None and content_el.text else ""

        # Atom release notes wrap HTML in <h3>Type</h3> ... content
        # We split by <h3> tags to isolate each update.
        parts = re.split(r'<h3[^>]*>(.*?)</h3>', content_html, flags=re.IGNORECASE)

        if len(parts) <= 1:
            # If no <h3> header found, treat entire content as one General update
            clean_text = clean_html_tags(content_html)
            updates.append({
                "id": f"{date_str.replace(' ', '_').replace(',', '')}_general",
                "date": date_str,
                "updated": updated_str,
                "link": link_str,
                "type": "General",
                "body_html": content_html,
                "body_text": clean_text
            })
            continue

        # parts[0] is everything before the first <h3> (usually whitespace)
        # parts[1] is the type, parts[2] is the body, and so on.
        idx = 0
        for i in range(1, len(parts), 2):
            if i + 1 < len(parts):
                update_type = parts[i].strip()
                update_body = parts[i+1].strip()
                clean_text = clean_html_tags(update_body)

                # Create a unique ID for indexing and front-end keying
                date_id = date_str.replace(' ', '_').replace(',', '')
                type_id = update_type.lower().replace(' ', '_')
                update_id = f"{date_id}_{type_id}_{idx}"
                idx += 1

                updates.append({
                    "id": update_id,
                    "date": date_str,
                    "updated": updated_str,
                    # Fallback or anchored links
                    "link": f"{link_str}#{date_id}" if link_str else "",
                    "type": update_type.capitalize(),
                    "body_html": update_body,
                    "body_text": clean_text
                })

    return updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('force', 'false').lower() == 'true'
    current_time = time.time()

    # Serve from cache if available and not expired/forced
    if not force_refresh and cache["data"] is not None and (current_time - cache["last_fetched"] < CACHE_DURATION_SECONDS):
        logger.info("Serving release notes from cache")
        return jsonify({
            "status": "success",
            "source": "cache",
            "last_fetched": cache["last_fetched"],
            "data": cache["data"]
        })

    logger.info("Fetching fresh release notes from Cloud Feed")
    try:
        req = urllib.request.Request(
            FEED_URL, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read().decode('utf-8')
        
        updates = parse_xml_feed(xml_data)
        
        # Update cache
        cache["data"] = updates
        cache["last_fetched"] = current_time

        return jsonify({
            "status": "success",
            "source": "live",
            "last_fetched": current_time,
            "data": updates
        })
    except Exception as e:
        logger.error(f"Failed to fetch release notes: {e}")
        # If live fetch fails, fallback to expired cache if available
        if cache["data"] is not None:
            logger.warning("Live fetch failed, serving stale cache")
            return jsonify({
                "status": "warning",
                "message": f"Failed to refresh feed ({str(e)}). Displaying cached data.",
                "source": "cache_fallback",
                "last_fetched": cache["last_fetched"],
                "data": cache["data"]
            })
        return jsonify({
            "status": "error",
            "message": f"Could not retrieve release notes: {str(e)}",
            "data": []
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
