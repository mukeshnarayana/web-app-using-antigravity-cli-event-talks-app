// Application State
const state = {
  notes: [],
  filteredNotes: [],
  activeFilter: 'all',
  searchQuery: '',
  selectedNote: null
};

// DOM References
const elements = {
  notesGrid: document.getElementById('notes-grid'),
  loadingContainer: document.getElementById('loading-container'),
  emptyState: document.getElementById('empty-state'),
  searchInput: document.getElementById('search-input'),
  searchClearBtn: document.getElementById('search-clear-btn'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnRefreshText: document.getElementById('btn-refresh-text'),
  iconSpinner: document.getElementById('icon-spinner'),
  statusText: document.getElementById('status-text'),
  statusDot: document.querySelector('.status-dot'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  categoryFilters: document.getElementById('category-filters'),
  
  // Modal Elements
  tweetModal: document.getElementById('tweet-modal'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  btnCancelTweet: document.getElementById('btn-cancel-tweet'),
  btnSubmitTweet: document.getElementById('btn-submit-tweet'),
  tweetTextarea: document.getElementById('tweet-textarea'),
  previewBadge: document.getElementById('preview-badge'),
  previewDate: document.getElementById('preview-date'),
  previewTextContent: document.getElementById('preview-text-content'),
  charCountText: document.getElementById('char-count-text'),
  progressRingIndicator: document.getElementById('progress-ring-indicator'),
  limitWarningMsg: document.getElementById('limit-warning-msg'),
  
  // Toast container
  toastContainer: document.getElementById('toast-container')
};

// Progress Ring Configuration
const CIRCUMFERENCE = 69.1; // 2 * Math.PI * 11

// Initial Setup
document.addEventListener('DOMContentLoaded', () => {
  initEventListeners();
  fetchReleaseNotes(false);
});

// Event Listeners
function initEventListeners() {
  // Refresh Feed
  elements.btnRefresh.addEventListener('click', () => {
    fetchReleaseNotes(true);
  });

  // Search Input
  elements.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value.toLowerCase();
    
    // Toggle Clear button visibility
    if (state.searchQuery.length > 0) {
      elements.searchClearBtn.style.display = 'flex';
    } else {
      elements.searchClearBtn.style.display = 'none';
    }
    
    applyFiltersAndRender();
  });

  // Clear Search Input Button
  elements.searchClearBtn.addEventListener('click', () => {
    elements.searchInput.value = '';
    state.searchQuery = '';
    elements.searchClearBtn.style.display = 'none';
    applyFiltersAndRender();
    elements.searchInput.focus();
  });

  // Empty State Reset
  elements.btnClearSearch.addEventListener('click', resetAllFilters);

  // Tab Filtering
  elements.categoryFilters.addEventListener('click', (e) => {
    const tabButton = e.target.closest('.filter-tab');
    if (!tabButton) return;

    // Toggle active state in UI
    document.querySelectorAll('.filter-tab').forEach(tab => tab.classList.remove('active'));
    tabButton.classList.add('active');

    state.activeFilter = tabButton.dataset.type;
    applyFiltersAndRender();
  });

  // Close Tweet Modal
  elements.btnCloseModal.addEventListener('click', closeTweetModal);
  elements.btnCancelTweet.addEventListener('click', closeTweetModal);
  
  // Click outside modal card to close
  elements.tweetModal.addEventListener('click', (e) => {
    if (e.target === elements.tweetModal) {
      closeTweetModal();
    }
  });

  // Textarea input watcher for character limits
  elements.tweetTextarea.addEventListener('input', handleComposerInput);

  // Tweet Submission
  elements.btnSubmitTweet.addEventListener('click', submitTweet);
}

// Fetch Release Notes from API
async function fetchReleaseNotes(force = false) {
  setLoadingState(true);
  
  try {
    const url = `/api/release-notes${force ? '?force=true' : ''}`;
    const response = await fetch(url);
    const result = await response.json();
    
    if (result.status === 'success' || result.status === 'warning') {
      state.notes = result.data;
      
      // Update Sync Status Text
      const timeStr = formatLastFetched(result.last_fetched);
      elements.statusText.textContent = `Synced ${timeStr}`;
      
      if (result.status === 'warning') {
        showToast(result.message, 'warning');
      } else if (force) {
        showToast('Release notes successfully refreshed!', 'success');
      }
    } else {
      throw new Error(result.message || 'Unknown backend error');
    }
  } catch (error) {
    console.error('Error fetching release notes:', error);
    showToast(error.message || 'Failed to connect to release feed.', 'error');
  } finally {
    setLoadingState(false);
    applyFiltersAndRender();
  }
}

// Toggle Loading Indicator UI States
function setLoadingState(isLoading) {
  if (isLoading) {
    elements.loadingContainer.style.display = 'grid';
    elements.notesGrid.style.display = 'none';
    elements.emptyState.style.display = 'none';
    
    elements.iconSpinner.classList.add('spinning');
    elements.btnRefresh.disabled = true;
    elements.btnRefreshText.textContent = 'Updating...';
    elements.statusDot.className = 'status-dot loading';
    elements.statusText.textContent = 'Fetching feed...';
  } else {
    elements.loadingContainer.style.display = 'none';
    elements.notesGrid.style.display = 'grid';
    
    elements.iconSpinner.classList.remove('spinning');
    elements.btnRefresh.disabled = false;
    elements.btnRefreshText.textContent = 'Refresh Feed';
    elements.statusDot.className = 'status-dot green';
  }
}

// Filtering & Rendering Engine
function applyFiltersAndRender() {
  // Filter by category tab
  let notes = state.notes;
  if (state.activeFilter !== 'all') {
    notes = notes.filter(n => n.type.toLowerCase() === state.activeFilter);
  }

  // Filter by search query
  if (state.searchQuery) {
    notes = notes.filter(n => 
      n.body_text.toLowerCase().includes(state.searchQuery) ||
      n.date.toLowerCase().includes(state.searchQuery) ||
      n.type.toLowerCase().includes(state.searchQuery)
    );
  }

  state.filteredNotes = notes;
  renderNotes();
}

function renderNotes() {
  elements.notesGrid.innerHTML = '';
  
  if (state.filteredNotes.length === 0) {
    elements.notesGrid.style.display = 'none';
    elements.emptyState.style.display = 'block';
    return;
  }
  
  elements.notesGrid.style.display = 'grid';
  elements.emptyState.style.display = 'none';
  
  state.filteredNotes.forEach((note, index) => {
    const card = document.createElement('article');
    card.className = `note-card type-${note.type.toLowerCase()}`;
    // Entry animation delay for a staggered load effect
    card.style.animation = `slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) ${index * 0.05}s both`;
    
    card.innerHTML = `
      <div class="card-header">
        <span class="card-badge">${note.type}</span>
        <span class="card-date">${note.date}</span>
      </div>
      <div class="card-body">
        ${note.body_html}
      </div>
      <div class="card-actions">
        ${note.link ? `
          <a href="${note.link}" target="_blank" rel="noopener noreferrer" class="card-link" title="Open official GCP documentation page">
            <span>Official Docs</span>
            <svg class="card-link-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor" xmlns="http://www.w3.org/2000/svg">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>
        ` : '<span></span>'}
        <button class="btn-tweet" data-id="${note.id}" aria-label="Share update on X / Twitter">
          <svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
          </svg>
          Share
        </button>
      </div>
    `;
    
    // Bind Tweet modal trigger
    card.querySelector('.btn-tweet').addEventListener('click', () => {
      openTweetModal(note);
    });
    
    elements.notesGrid.appendChild(card);
  });
}

// Reset Search & Tab Filters
function resetAllFilters() {
  elements.searchInput.value = '';
  state.searchQuery = '';
  elements.searchClearBtn.style.display = 'none';
  state.activeFilter = 'all';
  
  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.classList.remove('active');
    if (tab.dataset.type === 'all') {
      tab.classList.add('active');
    }
  });
  
  applyFiltersAndRender();
}

// Open Tweet modal and draft initial content
function openTweetModal(note) {
  state.selectedNote = note;
  
  // Set meta details
  elements.previewBadge.textContent = note.type;
  elements.previewBadge.parentElement.className = `preview-meta`;
  elements.previewBadge.style.color = `var(--color-${note.type.toLowerCase()}, var(--color-general))`;
  elements.previewBadge.style.borderColor = `rgba(var(--color-${note.type.toLowerCase()}-rgb, var(--color-general-rgb)), 0.3)`;
  elements.previewBadge.style.background = `rgba(var(--color-${note.type.toLowerCase()}-rgb, var(--color-general-rgb)), 0.08)`;
  elements.previewDate.textContent = note.date;
  elements.previewTextContent.textContent = note.body_text;
  
  // Auto-compose Tweet draft
  const prefix = `BigQuery ${note.type} (${note.date}): `;
  const linkText = note.link ? ` ${note.link}` : '';
  const maxBodyLength = 280 - prefix.length - linkText.length;
  
  let snippet = note.body_text;
  if (snippet.length > maxBodyLength) {
    snippet = snippet.substring(0, maxBodyLength - 4).trim() + '...';
  }
  
  const draft = `${prefix}${snippet}${linkText}`;
  elements.tweetTextarea.value = draft;
  
  // Reset character counts & modal view
  handleComposerInput();
  elements.tweetModal.style.display = 'flex';
  elements.tweetTextarea.focus();
  
  // Prevent body scroll
  document.body.style.overflow = 'hidden';
}

function closeTweetModal() {
  elements.tweetModal.style.display = 'none';
  state.selectedNote = null;
  document.body.style.overflow = '';
}

// Manage Tweet Composition (Character limits & Rings)
function handleComposerInput() {
  const text = elements.tweetTextarea.value;
  const len = text.length;
  const remaining = 280 - len;
  
  elements.charCountText.textContent = remaining;
  
  // Update visual progress ring SVG
  const ratio = Math.min(len / 280, 1);
  const strokeOffset = CIRCUMFERENCE - (ratio * CIRCUMFERENCE);
  elements.progressRingIndicator.style.strokeDashoffset = strokeOffset;
  
  // Ring colors and alerts
  if (remaining < 0) {
    elements.progressRingIndicator.style.stroke = 'var(--color-breaking)';
    elements.charCountText.style.color = 'var(--color-breaking)';
    elements.btnSubmitTweet.disabled = true;
    elements.btnSubmitTweet.style.opacity = 0.5;
    elements.limitWarningMsg.style.display = 'block';
  } else if (remaining <= 30) {
    elements.progressRingIndicator.style.stroke = 'var(--color-change)';
    elements.charCountText.style.color = 'var(--color-change)';
    elements.btnSubmitTweet.disabled = false;
    elements.btnSubmitTweet.style.opacity = 1;
    elements.limitWarningMsg.style.display = 'none';
  } else {
    elements.progressRingIndicator.style.stroke = 'var(--color-primary)';
    elements.charCountText.style.color = 'var(--text-secondary)';
    elements.btnSubmitTweet.disabled = false;
    elements.btnSubmitTweet.style.opacity = 1;
    elements.limitWarningMsg.style.display = 'none';
  }
}

// Perform Redirect Tweet
function submitTweet() {
  const tweetText = elements.tweetTextarea.value;
  if (tweetText.length > 280) {
    showToast('Tweet content exceeds the 280 character limit.', 'error');
    return;
  }
  
  const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
  window.open(shareUrl, '_blank', 'noopener,noreferrer');
  closeTweetModal();
  showToast('Opened Twitter sharing portal!', 'success');
}

// Utility Helpers
function formatLastFetched(epoch) {
  if (!epoch) return 'Never';
  const diffMs = Date.now() - (epoch * 1000);
  const diffSecs = Math.floor(diffMs / 1000);
  
  if (diffSecs < 10) return 'just now';
  if (diffSecs < 60) return `${diffSecs}s ago`;
  
  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m ago`;
  
  const dateObj = new Date(epoch * 1000);
  return dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Custom Toast Banner Engine
function showToast(message, type = 'general') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  // Set icons based on type
  let icon = '';
  if (type === 'success') {
    icon = `<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"></path></svg>`;
  } else if (type === 'error') {
    icon = `<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd"></path></svg>`;
  } else if (type === 'warning') {
    icon = `<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor"><path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd"></path></svg>`;
  } else {
    icon = `<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd"></path></svg>`;
  }
  
  toast.innerHTML = `${icon}<span>${message}</span>`;
  elements.toastContainer.appendChild(toast);
  
  // Remove toast after 4 seconds
  setTimeout(() => {
    toast.style.animation = 'none';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'transform 0.3s ease-in';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}
