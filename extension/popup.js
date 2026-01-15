// Storage keys
const STORAGE_KEY = 'collections';
const STORAGE_KEY_COMPRESSED = 'collections_compressed';
const STORAGE_KEY_CHUNKS = 'collections_chunks';
const CHUNK_SIZE = 7000; // Stay under 8KB per item limit
const DB_NAME = 'CollectionsDB';
const DB_VERSION = 1;
const STORE_NAME = 'folders';

// State
let folders = [];
let currentEditingFolderId = null;
let isInSaveMode = false; // Track if we're creating a collection from save flow
let searchQuery = ''; // Current search query
let isMultiSelectMode = false; // Track if in multi-select mode
let selectedSites = new Set(); // Set of {folderId, siteId}
let pendingImport = null; // Store parsed bookmarks for import
let pendingImportStats = null; // Store import optimization stats
let db = null; // IndexedDB instance
let searchDebounceTimer = null; // Debounce timer for search
let isPreviewMode = false; // Track if preview mode is enabled

// Initialize IndexedDB
async function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      console.log('✅ IndexedDB initialized');
      resolve(db);
    };
    
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        console.log('✅ IndexedDB object store created');
      }
    };
  });
}

// Save to IndexedDB
async function saveToIndexedDB(data) {
  if (!db) await initDB();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put({ id: STORAGE_KEY, folders: data });
    
    request.onsuccess = () => {
      console.log('✅ Saved to IndexedDB');
      resolve();
    };
    request.onerror = () => reject(request.error);
  });
}

// Load from IndexedDB
async function loadFromIndexedDB() {
  if (!db) await initDB();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(STORAGE_KEY);
    
    request.onsuccess = () => {
      const result = request.result;
      if (result && result.folders) {
        resolve(result.folders);
      } else {
        resolve(null);
      }
    };
    request.onerror = () => reject(request.error);
  });
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
  console.log('Extension initializing...');
  await initDB();
  
  // Check if we have access to chrome.storage
  if (!chrome.storage || !chrome.storage.sync) {
    console.error('❌ Chrome storage API not available!');
    alert('Storage API not available. Please reload the extension.');
    return;
  }
  
  await loadFolders();
  
  await loadCurrentTab();
  setupEventListeners();
  renderFolders();
  updateFolderSelect();
});

// Event Listeners
function setupEventListeners() {
  // Add folder button
  const addBtn = document.getElementById('addFolderBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      openFolderModal();
    });
  } else {
    console.error('❌ Add folder button not found!');
  }
  
  // Save tab button - opens modal to choose collection
  document.getElementById('saveTabBtn').addEventListener('click', openSaveToCollectionModal);
  
  // Modal controls - folder modal
  document.getElementById('closeModal').addEventListener('click', closeFolderModal);
  document.getElementById('cancelBtn').addEventListener('click', closeFolderModal);
  document.getElementById('saveFolderBtn').addEventListener('click', saveFolderFromModal);
  
  // Modal controls - save to collection modal
  document.getElementById('closeSaveModal').addEventListener('click', closeSaveToCollectionModal);
  document.getElementById('createNewFromSave').addEventListener('click', () => {
    closeSaveToCollectionModal();
    isInSaveMode = true;
    openFolderModal();
  });
  
  // Enter key in folder name input
  document.getElementById('folderNameInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      saveFolderFromModal();
    }
  });
  
  // Click outside modal to close
  document.getElementById('folderModal').addEventListener('click', (e) => {
    if (e.target.id === 'folderModal') {
      closeFolderModal();
    }
  });
  
  document.getElementById('saveToCollectionModal').addEventListener('click', (e) => {
    if (e.target.id === 'saveToCollectionModal') {
      closeSaveToCollectionModal();
    }
  });
  
  // Multi-select toolbar buttons
  document.getElementById('cancelSelectBtn').addEventListener('click', exitMultiSelectMode);
  document.getElementById('deleteSelectedBtn').addEventListener('click', deleteSelectedSites);
  document.getElementById('moveSelectedBtn').addEventListener('click', showMoveSelectedMenu);
  
  // Import bookmarks
  const importBtn = document.getElementById('importBtn');
  const importInput = document.getElementById('importInput');
  
  importBtn.addEventListener('click', () => {
    importInput.click();
  });
  
  importInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      importBookmarks(file);
    }
  });
  
  // Import modal controls
  document.getElementById('closeImportModal').addEventListener('click', closeImportModal);
  document.getElementById('cancelImportBtn').addEventListener('click', closeImportModal);
  document.getElementById('importAddBtn').addEventListener('click', () => processImport('add'));
  document.getElementById('importReplaceBtn').addEventListener('click', () => processImport('replace'));
  
  // Preview toggle
  document.getElementById('togglePreviewBtn').addEventListener('click', togglePreviewMode);
  
  // Move to modal controls
  document.getElementById('closeMoveToModal').addEventListener('click', closeMoveToModal);
  document.getElementById('cancelMoveToBtn').addEventListener('click', closeMoveToModal);
  
  // Search functionality
  const searchInput = document.getElementById('searchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    clearSearchBtn.style.display = searchQuery ? 'flex' : 'none';
    
    clearTimeout(searchDebounceTimer);
    
    // In list view, render instantly (no iframes to load)
    // In preview mode, debounce to avoid reloading iframes on every keystroke
    if (isPreviewMode) {
      searchDebounceTimer = setTimeout(() => {
        renderFolders();
      }, 600); // Reduced to 600ms for faster preview updates
    } else {
      renderFolders(); // Instant in list view
    }
  });
  
  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.style.display = 'none';
    clearTimeout(searchDebounceTimer); // Cancel any pending search
    renderFolders();
    searchInput.focus();
  });
}

// Load folders from storage
async function loadFolders() {
  try {
    // Try compressed single item first
    let result = await chrome.storage.sync.get([STORAGE_KEY_COMPRESSED]);
    if (result[STORAGE_KEY_COMPRESSED]) {
      const decompressed = LZString.decompressFromUTF16(result[STORAGE_KEY_COMPRESSED]);
      folders = JSON.parse(decompressed);
      return;
    }
    
    // Try chunked data
    result = await chrome.storage.sync.get([STORAGE_KEY_CHUNKS]);
    if (result[STORAGE_KEY_CHUNKS]) {
      const chunkCount = result[STORAGE_KEY_CHUNKS];
      
      // Load all chunks
      const chunkKeys = [];
      for (let i = 0; i < chunkCount; i++) {
        chunkKeys.push(`${STORAGE_KEY_CHUNKS}_${i}`);
      }
      const chunkData = await chrome.storage.sync.get(chunkKeys);
      
      // Reconstruct compressed data
      let compressed = '';
      for (let i = 0; i < chunkCount; i++) {
        compressed += chunkData[`${STORAGE_KEY_CHUNKS}_${i}`] || '';
      }
      
      const decompressed = LZString.decompressFromUTF16(compressed);
      folders = JSON.parse(decompressed);
      return;
    }
    
    // Try IndexedDB for very large datasets
    const indexedDBData = await loadFromIndexedDB();
    if (indexedDBData && indexedDBData.length > 0) {
      folders = indexedDBData;
      return;
    }
    
    // Legacy: Try old uncompressed format
    result = await chrome.storage.sync.get([STORAGE_KEY]);
    if (result[STORAGE_KEY] && result[STORAGE_KEY].length > 0) {
      folders = result[STORAGE_KEY];
      return;
    }
    
    // Try local storage as last resort
    result = await chrome.storage.local.get([STORAGE_KEY]);
    if (result[STORAGE_KEY] && result[STORAGE_KEY].length > 0) {
      folders = result[STORAGE_KEY];
      return;
    }
    
    folders = [];
    
  } catch (error) {
    console.error('❌ Error loading folders:', error);
    folders = [];
  }
}

// Save folders to storage with compression and chunking
async function saveFolders() {
  try {
    const dataStr = JSON.stringify(folders);
    const dataSize = new Blob([dataStr]).size;
    const sizeKB = (dataSize/1024).toFixed(2);
    const sizeMB = (dataSize/1024/1024).toFixed(2);
    console.log(`📊 Original data size: ${dataSize} bytes (${sizeKB} KB / ${sizeMB} MB)`);
    
    // Compress the data
    const compressed = LZString.compressToUTF16(dataStr);
    const compressedSize = new Blob([compressed]).size;
    const compressedKB = (compressedSize/1024).toFixed(2);
    const compressionRatio = ((1 - compressedSize/dataSize) * 100).toFixed(1);
    console.log(`📦 Compressed size: ${compressedSize} bytes (${compressedKB} KB) - ${compressionRatio}% smaller`);
    
    // If compressed data fits in sync storage (under 100KB total)
    if (compressedSize < 90000) { // Leave some buffer
      await chrome.storage.sync.set({ 
        [STORAGE_KEY_COMPRESSED]: compressed,
        [STORAGE_KEY_CHUNKS]: null // Clear chunks if exists
      });
      console.log('✅ Saved compressed data to SYNC storage');
      return 'sync-compressed';
    }
    
    // If still too large, split into chunks
    if (compressedSize < 500000) { // Up to ~500KB can be chunked (max ~8KB per item, 512KB total limit)
      const chunks = [];
      for (let i = 0; i < compressed.length; i += CHUNK_SIZE) {
        chunks.push(compressed.slice(i, i + CHUNK_SIZE));
      }
      
      console.log(`📦 Splitting into ${chunks.length} chunks`);
      
      // Save chunk count and chunks
      const chunkData = { [STORAGE_KEY_CHUNKS]: chunks.length };
      for (let i = 0; i < chunks.length; i++) {
        chunkData[`${STORAGE_KEY_CHUNKS}_${i}`] = chunks[i];
      }
      
      await chrome.storage.sync.set(chunkData);
      await chrome.storage.sync.remove([STORAGE_KEY_COMPRESSED]); // Clear single compressed if exists
      
      console.log('✅ Saved chunked data to SYNC storage');
      return 'sync-chunked';
    }
    
    // Data is too large even for chunking, use IndexedDB
    console.warn('⚠️ Data too large for sync storage, using IndexedDB');
    await saveToIndexedDB(folders);
    
    // Clear old sync data
    await chrome.storage.sync.remove([STORAGE_KEY_COMPRESSED, STORAGE_KEY_CHUNKS]);
    
    console.log('✅ Saved to IndexedDB');
    return 'indexeddb';
    
  } catch (error) {
    console.error('❌ Error saving folders:', error);
    // Fallback to IndexedDB
    try {
      await saveToIndexedDB(folders);
      console.log('✅ Saved to IndexedDB as fallback');
      return 'indexeddb';
    } catch (dbError) {
      console.error('❌ Error saving to IndexedDB:', dbError);
      throw dbError;
    }
  }
}

// Load current tab information
async function loadCurrentTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      document.getElementById('currentTabTitle').textContent = tab.title || 'Untitled';
    }
  } catch (error) {
    console.error('Error loading current tab:', error);
    document.getElementById('currentTabTitle').textContent = 'Error loading tab';
  }
}

// Open modal to choose collection to save to
async function openSaveToCollectionModal() {
  if (folders.length === 0) {
    // If no collections exist, open create modal directly
    isInSaveMode = true;
    openFolderModal();
    return;
  }
  
  const modal = document.getElementById('saveToCollectionModal');
  const collectionsList = document.getElementById('collectionsList');
  const siteNameInput = document.getElementById('siteNameInput');
  const siteUrlDisplay = document.getElementById('siteUrlDisplay');
  
  // Load current tab and set the name input and URL display
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      siteNameInput.value = tab.title || 'Untitled';
      siteUrlDisplay.textContent = tab.url || '';
    }
  } catch (error) {
    console.error('Error loading current tab:', error);
    siteNameInput.value = 'Untitled';
    siteUrlDisplay.textContent = '';
  }
  
  // Render collections list
  collectionsList.innerHTML = folders.map(folder => `
    <div class="collection-item" data-folder-id="${folder.id}">
      <span class="collection-item-name">${escapeHtml(folder.name)}</span>
      <span class="collection-item-count">${folder.sites.length}</span>
    </div>
  `).join('');
  
  // Add click listeners to collection items
  document.querySelectorAll('.collection-item').forEach(item => {
    item.addEventListener('click', function() {
      const folderId = this.getAttribute('data-folder-id');
      saveToCollection(folderId);
    });
  });
  
  modal.classList.add('show');
  
  // Focus and select the site name input
  setTimeout(() => {
    siteNameInput.focus();
    siteNameInput.select();
  }, 100);
}

// Close save to collection modal
function closeSaveToCollectionModal() {
  const modal = document.getElementById('saveToCollectionModal');
  modal.classList.remove('show');
}

// Save current tab to selected collection
async function saveToCollection(folderId) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
      showNotification('Could not get current tab', 'error');
      return;
    }
    
    const folder = folders.find(f => f.id === folderId);
    if (!folder) {
      showNotification('Collection not found', 'error');
      return;
    }
    
    // Check if site already exists in collection
    const existingSite = folder.sites.find(s => s.url === tab.url);
    if (existingSite) {
      closeSaveToCollectionModal();
      showNotification('Site already saved in this collection', 'warning');
      return;
    }
    
    // Get custom site name from input
    const siteNameInput = document.getElementById('siteNameInput');
    const customTitle = siteNameInput.value.trim() || tab.title || 'Untitled';
    
    // Cache favicon URL
    let faviconUrl = '';
    try {
      const domain = new URL(tab.url).hostname;
      faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=16`;
    } catch (e) {
      faviconUrl = '';
    }
    
    // Add site to folder
    const site = {
      id: generateId(),
      title: customTitle,
      url: tab.url,
      faviconUrl: faviconUrl,
      addedAt: Date.now()
    };
    
    folder.sites.push(site);
    await saveFolders();
    renderFolders();
    closeSaveToCollectionModal();
    
    showNotification('Site saved successfully!', 'success');
  } catch (error) {
    console.error('Error saving tab:', error);
    showNotification('Error saving site', 'error');
  }
}

// Render folders
function renderFolders() {
  const container = document.getElementById('foldersContainer');
  const emptyState = document.getElementById('emptyState');
  
  // Toggle preview mode class
  if (isPreviewMode) {
    container.classList.add('preview-mode');
  } else {
    container.classList.remove('preview-mode');
  }
  
  if (folders.length === 0) {
    console.log('No folders to render, showing empty state');
    container.innerHTML = '';
    emptyState.classList.add('show');
    return;
  }
  
  emptyState.classList.remove('show');
  
  // Filter folders and sites based on search query
  let filteredFolders = folders;
  let hasResults = false;
  
  if (searchQuery) {
    filteredFolders = folders.map(folder => {
      // Check if folder name matches
      const folderMatches = folder.name.toLowerCase().includes(searchQuery);
      
      // Filter sites that match the search
      const filteredSites = folder.sites.filter(site => 
        site.title.toLowerCase().includes(searchQuery) || 
        site.url.toLowerCase().includes(searchQuery)
      );
      
      // Include folder if name matches or has matching sites
      if (folderMatches || filteredSites.length > 0) {
        hasResults = true;
        
        // In preview mode during search, limit to first 20 sites per folder to avoid loading too many iframes
        const sitesToShow = (isPreviewMode && searchQuery) 
          ? (folderMatches ? folder.sites.slice(0, 20) : filteredSites.slice(0, 20))
          : (folderMatches ? folder.sites : filteredSites);
        
        return {
          ...folder,
          sites: sitesToShow,
          isExpanded: true // Auto-expand folders with matches
        };
      }
      return null;
    }).filter(f => f !== null);
    
    if (!hasResults) {
      container.innerHTML = '<div class="search-no-results">No results found for "' + escapeHtml(searchQuery) + '"</div>';
      return;
    }
  }
  
  container.innerHTML = filteredFolders.map(folder => `
    <div class="folder ${searchQuery && folder.isExpanded ? 'expanded' : ''} ${folder.isExpanded ? 'expanded' : ''}" data-folder-id="${folder.id}">
      <div class="folder-header folder-drop-zone" data-folder-id="${folder.id}">
        <div class="folder-info">
          <span class="folder-name" data-folder-id="${folder.id}">${highlightText(folder.name, searchQuery)}</span>
          <span class="folder-count">${folder.sites.length}</span>
        </div>
        <div class="folder-actions">
          <button class="folder-action-btn folder-delete-btn" data-folder-id="${folder.id}" title="Delete collection">Delete</button>
        </div>
      </div>
      <div class="folder-content">
        <ul class="site-list">
          ${folder.sites.length === 0 ? '<li class="site-item"><div class="site-info"><div class="site-title" style="color: #999;">No sites yet</div></div></li>' : ''}
          ${folder.sites.map((site, siteIndex) => {
            // Cache favicon URL in site object if not exists
            if (!site.faviconUrl) {
              try {
                const domain = new URL(site.url).hostname;
                site.faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=16`;
              } catch (e) {
                site.faviconUrl = '';
              }
            }
            
            // Check if we should show preview (only in preview mode AND folder is expanded)
            const shouldShowPreview = isPreviewMode && folder.isExpanded;
            
            // Load first 4 iframes immediately (2 rows), lazy load the rest
            const loadImmediately = siteIndex < 4;
            const iframeAttr = loadImmediately 
              ? `src="${escapeHtml(site.url)}"` 
              : `data-src="${escapeHtml(site.url)}"`;
            const lazyClass = loadImmediately ? '' : 'lazy-loading';
            
            return `
            <li class="site-item" draggable="true" data-site-id="${site.id}" data-folder-id="${folder.id}">
              ${shouldShowPreview ? `
                <div class="site-info site-link site-preview-container ${lazyClass}" data-url="${escapeHtml(site.url)}">
                  <iframe class="site-preview-frame lazy-iframe" ${iframeAttr} sandbox="allow-scripts allow-same-origin"></iframe>
                  <div class="site-title-overlay">
                    <img class="site-favicon" src="${site.faviconUrl}" alt="">
                    <div class="site-title">${highlightText(site.title, searchQuery)}</div>
                  </div>
                </div>
              ` : `
                <div class="site-info site-link" data-url="${escapeHtml(site.url)}">
                  <img class="site-favicon" src="${site.faviconUrl}" alt="">
                  <div>
                    <div class="site-title">${highlightText(site.title, searchQuery)}</div>
                    <div class="site-url">${highlightText(site.url, searchQuery)}</div>
                  </div>
                </div>
              `}
              <div class="site-actions">
                <button class="site-action-btn site-delete-btn" data-folder-id="${folder.id}" data-site-id="${site.id}" title="Remove site">Remove</button>
              </div>
            </li>
            `;
          }).join('')}
        </ul>
      </div>
    </div>
  `).join('');
  
  // Add event listeners after rendering
  attachFolderEventListeners();
  
  // Load remaining iframes progressively in preview mode
  if (isPreviewMode) {
    loadLazyIframes();
  }
}

// Progressively load lazy iframes (after first 5)
function loadLazyIframes() {
  const lazyIframes = document.querySelectorAll('.lazy-iframe[data-src]:not([src])');
  
  if (lazyIframes.length === 0) return;
  
  let currentIndex = 0;
  const batchSize = 3; // Load 3 at a time for smooth experience
  const delayBetweenBatches = 400; // 400ms between batches
  
  function loadNextBatch() {
    const endIndex = Math.min(currentIndex + batchSize, lazyIframes.length);
    
    for (let i = currentIndex; i < endIndex; i++) {
      const iframe = lazyIframes[i];
      const src = iframe.getAttribute('data-src');
      
      if (src) {
        // Remove lazy-loading class from container
        const container = iframe.closest('.site-preview-container');
        if (container) {
          container.classList.remove('lazy-loading');
        }
        
        iframe.src = src;
        iframe.removeAttribute('data-src');
      }
    }
    
    currentIndex = endIndex;
    
    // Schedule next batch if there are more iframes to load
    if (currentIndex < lazyIframes.length) {
      setTimeout(loadNextBatch, delayBetweenBatches);
    }
  }
  
  // Start loading after a short delay to let first 5 render
  setTimeout(loadNextBatch, 200);
}

// Update folder select dropdown (no longer needed but keeping for compatibility)
function updateFolderSelect() {
  // This function is no longer needed since we removed the dropdown
  // Keeping it empty to avoid breaking existing code that calls it
}

// Attach event listeners to folder elements
function attachFolderEventListeners() {
  // Toggle folder expand/collapse
  document.querySelectorAll('.folder-header').forEach(header => {
    header.addEventListener('click', function(e) {
      // Don't toggle if clicking on action buttons or folder name
      if (e.target.closest('.folder-actions') || e.target.closest('.folder-name')) {
        return;
      }
      const folderElement = this.closest('.folder');
      if (folderElement) {
        const folderId = folderElement.getAttribute('data-folder-id');
        const folder = folders.find(f => f.id === folderId);
        
        // Toggle expanded state
        folderElement.classList.toggle('expanded');
        
        if (folder) {
          const wasExpanded = folder.isExpanded;
          folder.isExpanded = folderElement.classList.contains('expanded');
          
          console.log('Folder clicked:', folder.name, 'Expanded:', folder.isExpanded);
          
          // Re-render in preview mode to load/unload iframes
          if (isPreviewMode) {
            renderFolders();
          }
        }
      }
    });
  });
  
  // Double-click folder name to edit
  document.querySelectorAll('.folder-name').forEach(nameElement => {
    nameElement.addEventListener('dblclick', function(e) {
      e.stopPropagation();
      const folderId = this.getAttribute('data-folder-id');
      editFolder(folderId);
    });
  });
  
  // Delete folder buttons
  document.querySelectorAll('.folder-delete-btn').forEach(btn => {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      const folderId = this.getAttribute('data-folder-id');
      deleteFolder(folderId);
    });
  });
  
  // Open site links
  document.querySelectorAll('.site-link').forEach(link => {
    link.addEventListener('click', function() {
      const url = this.getAttribute('data-url');
      chrome.tabs.create({ url: url });
    });
  });
  
  // Delete site buttons
  document.querySelectorAll('.site-delete-btn').forEach(btn => {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      const folderId = this.getAttribute('data-folder-id');
      const siteId = this.getAttribute('data-site-id');
      deleteSite(folderId, siteId);
    });
  });
  
  // Setup drag and drop
  setupDragAndDrop();
}

// Open folder modal
function openFolderModal(editingFolderId = null) {
  console.log('openFolderModal called, editingFolderId:', editingFolderId);
  
  const modal = document.getElementById('folderModal');
  const modalTitle = document.getElementById('modalTitle');
  const folderNameInput = document.getElementById('folderNameInput');
  
  console.log('Modal element:', modal);
  console.log('Modal title:', modalTitle);
  console.log('Folder name input:', folderNameInput);
  
  if (!modal) {
    console.error('❌ Modal not found!');
    return;
  }
  
  currentEditingFolderId = editingFolderId;
  
  if (editingFolderId) {
    const folder = folders.find(f => f.id === editingFolderId);
    if (folder) {
      modalTitle.textContent = 'Edit Collection';
      folderNameInput.value = folder.name;
    }
  } else {
    modalTitle.textContent = 'Create New Collection';
    folderNameInput.value = '';
  }
  
  console.log('Adding show class to modal');
  modal.classList.add('show');
  folderNameInput.focus();
  console.log('Modal should now be visible');
}

// Close folder modal
function closeFolderModal() {
  const modal = document.getElementById('folderModal');
  modal.classList.remove('show');
  currentEditingFolderId = null;
  isInSaveMode = false; // Reset save mode flag
}

// Save folder from modal
async function saveFolderFromModal() {
  const folderNameInput = document.getElementById('folderNameInput');
  const name = folderNameInput.value.trim();
  
  if (!name) {
    showNotification('Please enter a collection name', 'error');
    return;
  }
  
  console.log('Saving collection:', name);
  let newFolderId = null;
  
  if (currentEditingFolderId) {
    // Edit existing collection
    const folder = folders.find(f => f.id === currentEditingFolderId);
    if (folder) {
      folder.name = name;
      console.log('Updated existing collection');
    }
  } else {
    // Create new collection
    newFolderId = generateId();
    const newFolder = {
      id: newFolderId,
      name: name,
      sites: [],
      createdAt: Date.now()
    };
    console.log('Creating new collection:', newFolder);
    folders.push(newFolder);
    console.log('Total collections now:', folders.length);
    
    // Clear search when creating new collection so it shows up
    if (searchQuery && !isInSaveMode) {
      const searchInput = document.getElementById('searchInput');
      const clearSearchBtn = document.getElementById('clearSearchBtn');
      searchInput.value = '';
      searchQuery = '';
      clearSearchBtn.style.display = 'none';
      console.log('Cleared search filter');
    }
  }
  
  console.log('Saving to storage...');
  console.log('Folders before save:', JSON.stringify(folders));
  await saveFolders();
  console.log('Saved to storage');
  
  // Reload from storage to verify
  await loadFolders();
  console.log('Reloaded from storage:', JSON.stringify(folders));
  
  closeFolderModal();
  console.log('Rendering folders...');
  renderFolders();
  updateFolderSelect();
  console.log('Render complete');
  
  // If we're in save mode and created a new collection, automatically save the current tab to it
  if (isInSaveMode && newFolderId) {
    isInSaveMode = false;
    await saveToCollection(newFolderId);
  } else {
    const message = currentEditingFolderId ? 'Collection updated!' : 'Collection created!';
    console.log('Showing notification:', message);
    showNotification(message, 'success');
  }
}

// Edit folder
function editFolder(folderId) {
  openFolderModal(folderId);
}

// Delete collection
async function deleteFolder(folderId) {
  if (!confirm('Are you sure you want to delete this collection and all its sites?')) {
    return;
  }
  
  folders = folders.filter(f => f.id !== folderId);
  await saveFolders();
  renderFolders();
  updateFolderSelect();
  
  showNotification('Collection deleted', 'success');
}

// Delete site
async function deleteSite(folderId, siteId) {
  const folder = folders.find(f => f.id === folderId);
  if (folder) {
    // Remember if this folder was expanded
    const folderElement = document.querySelector(`[data-folder-id="${folderId}"]`);
    const wasExpanded = folderElement && folderElement.classList.contains('expanded');
    
    folder.sites = folder.sites.filter(s => s.id !== siteId);
    await saveFolders();
    renderFolders();
    
    // Re-expand the folder if it was expanded before
    if (wasExpanded) {
      setTimeout(() => {
        const newFolderElement = document.querySelector(`[data-folder-id="${folderId}"]`);
        if (newFolderElement) {
          newFolderElement.classList.add('expanded');
        }
      }, 0);
    }
    
    showNotification('Site removed', 'success');
  }
}

// Utility functions
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function highlightText(text, query) {
  if (!query) return escapeHtml(text);
  
  const escapedText = escapeHtml(text);
  const regex = new RegExp(`(${escapeRegex(query)})`, 'gi');
  return escapedText.replace(regex, '<span class="search-highlight">$1</span>');
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Setup drag and drop for sites
function setupDragAndDrop() {
  let draggedSite = null;
  let draggedFromFolder = null;
  let longPressTimer = null;
  
  // Make site items draggable
  document.querySelectorAll('.site-item').forEach(item => {
    // Long press for multi-select
    item.addEventListener('mousedown', function(e) {
      const siteId = this.getAttribute('data-site-id');
      const folderId = this.getAttribute('data-folder-id');
      
      longPressTimer = setTimeout(() => {
        // Enter multi-select mode
        if (!isMultiSelectMode) {
          enterMultiSelectMode();
        }
        toggleSiteSelection(folderId, siteId, this);
      }, 2000); // 2 seconds
      
      this.classList.add('selecting');
    });
    
    item.addEventListener('mouseup', function(e) {
      clearTimeout(longPressTimer);
      this.classList.remove('selecting');
    });
    
    item.addEventListener('mouseleave', function(e) {
      clearTimeout(longPressTimer);
      this.classList.remove('selecting');
    });
    
    // Click in multi-select mode
    item.addEventListener('click', function(e) {
      if (isMultiSelectMode && !e.target.closest('.site-link')) {
        e.stopPropagation();
        const siteId = this.getAttribute('data-site-id');
        const folderId = this.getAttribute('data-folder-id');
        toggleSiteSelection(folderId, siteId, this);
      }
    });
    
    item.addEventListener('dragstart', function(e) {
      if (isMultiSelectMode) {
        e.preventDefault();
        return;
      }
      draggedSite = this.getAttribute('data-site-id');
      draggedFromFolder = this.getAttribute('data-folder-id');
      this.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      console.log('Dragging site:', draggedSite, 'from folder:', draggedFromFolder);
    });
    
    item.addEventListener('dragend', function(e) {
      this.classList.remove('dragging');
      document.querySelectorAll('.folder-drop-zone').forEach(zone => {
        zone.classList.remove('drag-over');
      });
    });
  });
  
  // Make folder headers drop zones
  document.querySelectorAll('.folder-drop-zone').forEach(zone => {
    zone.addEventListener('dragover', function(e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      this.classList.add('drag-over');
    });
    
    zone.addEventListener('dragleave', function(e) {
      this.classList.remove('drag-over');
    });
    
    zone.addEventListener('drop', function(e) {
      e.preventDefault();
      this.classList.remove('drag-over');
      
      const targetFolderId = this.getAttribute('data-folder-id');
      
      if (draggedSite && draggedFromFolder && targetFolderId !== draggedFromFolder) {
        moveSiteToFolder(draggedSite, draggedFromFolder, targetFolderId);
      }
      
      draggedSite = null;
      draggedFromFolder = null;
    });
  });
}

// Move site from one folder to another
async function moveSiteToFolder(siteId, fromFolderId, toFolderId) {
  console.log('Moving site', siteId, 'from', fromFolderId, 'to', toFolderId);
  
  const fromFolder = folders.find(f => f.id === fromFolderId);
  const toFolder = folders.find(f => f.id === toFolderId);
  
  if (!fromFolder || !toFolder) {
    console.error('Source or target folder not found');
    return;
  }
  
  // Find the site
  const siteIndex = fromFolder.sites.findIndex(s => s.id === siteId);
  if (siteIndex === -1) {
    console.error('Site not found in source folder');
    return;
  }
  
  // Check if site already exists in target folder (by URL)
  const site = fromFolder.sites[siteIndex];
  const existsInTarget = toFolder.sites.some(s => s.url === site.url);
  
  if (existsInTarget) {
    showNotification('Site already exists in target collection', 'warning');
    return;
  }
  
  // Remove from source folder
  const [movedSite] = fromFolder.sites.splice(siteIndex, 1);
  
  // Add to target folder
  toFolder.sites.push(movedSite);
  
  // Save and re-render
  await saveFolders();
  renderFolders();
  
  showNotification('Site moved successfully!', 'success');
}

// Enter multi-select mode
function enterMultiSelectMode() {
  isMultiSelectMode = true;
  selectedSites.clear();
  document.getElementById('multiSelectToolbar').style.display = 'flex';
  updateSelectedCount();
  console.log('Entered multi-select mode');
}

// Exit multi-select mode
function exitMultiSelectMode() {
  isMultiSelectMode = false;
  selectedSites.clear();
  document.getElementById('multiSelectToolbar').style.display = 'none';
  
  // Remove selection styling
  document.querySelectorAll('.site-item.selected').forEach(item => {
    item.classList.remove('selected');
  });
  
  console.log('Exited multi-select mode');
}

// Toggle site selection
function toggleSiteSelection(folderId, siteId, element) {
  const key = `${folderId}:${siteId}`;
  
  if (selectedSites.has(key)) {
    selectedSites.delete(key);
    element.classList.remove('selected');
  } else {
    selectedSites.add(key);
    element.classList.add('selected');
  }
  
  updateSelectedCount();
}

// Update selected count display
function updateSelectedCount() {
  document.getElementById('selectedCount').textContent = selectedSites.size;
}

// Delete selected sites
async function deleteSelectedSites() {
  if (selectedSites.size === 0) return;
  
  if (!confirm(`Delete ${selectedSites.size} selected site(s)?`)) return;
  
  // Group by folder for efficient deletion
  const byFolder = {};
  selectedSites.forEach(key => {
    const [folderId, siteId] = key.split(':');
    if (!byFolder[folderId]) byFolder[folderId] = [];
    byFolder[folderId].push(siteId);
  });
  
  // Delete from each folder
  Object.keys(byFolder).forEach(folderId => {
    const folder = folders.find(f => f.id === folderId);
    if (folder) {
      folder.sites = folder.sites.filter(s => !byFolder[folderId].includes(s.id));
    }
  });
  
  await saveFolders();
  exitMultiSelectMode();
  renderFolders();
  showNotification('Selected sites deleted', 'success');
}

// Show move selected menu
function showMoveSelectedMenu() {
  if (selectedSites.size === 0) return;
  
  const modal = document.getElementById('moveToModal');
  const countSpan = document.getElementById('moveToCount');
  const collectionsList = document.getElementById('moveToCollectionsList');
  
  // Update count
  countSpan.textContent = selectedSites.size;
  
  // Get source folder IDs (folders that contain selected sites)
  const sourceFolderIds = new Set();
  selectedSites.forEach(siteKey => {
    const [folderId] = siteKey.split(':');
    sourceFolderIds.add(folderId);
  });
  
  // Render collections list (exclude source folders if all sites are from one folder)
  collectionsList.innerHTML = folders.map(folder => {
    // Don't show the source folder if all selected sites are from it
    if (sourceFolderIds.size === 1 && sourceFolderIds.has(folder.id)) {
      return '';
    }
    
    return `
      <div class="move-to-item" data-folder-id="${folder.id}">
        <span class="move-to-item-name">${escapeHtml(folder.name)}</span>
        <span class="move-to-item-count">${folder.sites.length}</span>
      </div>
    `;
  }).join('');
  
  // Add click handlers to collection items
  document.querySelectorAll('.move-to-item').forEach(item => {
    item.addEventListener('click', function() {
      const targetFolderId = this.getAttribute('data-folder-id');
      moveSelectedSitesToFolder(targetFolderId);
      closeMoveToModal();
    });
  });
  
  modal.classList.add('show');
}

function closeMoveToModal() {
  const modal = document.getElementById('moveToModal');
  modal.classList.remove('show');
}

// Move selected sites to a folder
async function moveSelectedSitesToFolder(targetFolderId) {
  const sitesToMove = [];
  
  // Collect all sites to move
  selectedSites.forEach(key => {
    const [folderId, siteId] = key.split(':');
    if (folderId === targetFolderId) return; // Skip if already in target
    
    const folder = folders.find(f => f.id === folderId);
    if (!folder) return;
    
    const site = folder.sites.find(s => s.id === siteId);
    if (site) {
      sitesToMove.push({ site, fromFolderId: folderId });
    }
  });
  
  const targetFolder = folders.find(f => f.id === targetFolderId);
  if (!targetFolder) return;
  
  let movedCount = 0;
  
  // Move each site
  sitesToMove.forEach(({ site, fromFolderId }) => {
    // Check if already exists
    const exists = targetFolder.sites.some(s => s.url === site.url);
    if (exists) return;
    
    // Remove from source
    const sourceFolder = folders.find(f => f.id === fromFolderId);
    if (sourceFolder) {
      const index = sourceFolder.sites.findIndex(s => s.id === site.id);
      if (index !== -1) {
        sourceFolder.sites.splice(index, 1);
        targetFolder.sites.push(site);
        movedCount++;
      }
    }
  });
  
  await saveFolders();
  exitMultiSelectMode();
  renderFolders();
  showNotification(`Moved ${movedCount} site(s) successfully!`, 'success');
}

// Import Chrome bookmarks
async function importBookmarks(file) {
  const reader = new FileReader();
  
  reader.onload = async function(e) {
    const html = e.target.result;
    console.log('Parsing bookmarks HTML...');
    
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      
      // Find all bookmark folders (DT tags that contain DL)
      const importedFolders = [];
      const mainDL = doc.querySelector('DL');
      
      if (!mainDL) {
        throw new Error('Invalid bookmarks file format');
      }
      
      // Parse folders and bookmarks
      parseFolderRecursive(mainDL, importedFolders);
      
      console.log('Found folders:', importedFolders.length);
      
      if (importedFolders.length === 0) {
        showNotification('No bookmarks found in file', 'warning');
        document.getElementById('importInput').value = '';
        return;
      }
      
      // Count original bookmarks
      const originalBookmarks = importedFolders.reduce((sum, f) => sum + f.sites.length, 0);
      
      // Optimize and clean the imported data
      const optimizationResult = optimizeImportedData(importedFolders);
      const optimizedFolders = optimizationResult.folders;
      const stats = optimizationResult.stats;
      
      if (optimizedFolders.length === 0) {
        showNotification('No valid bookmarks found after optimization', 'warning');
        document.getElementById('importInput').value = '';
        return;
      }
      
      // Store optimized data and stats for later processing
      pendingImport = optimizedFolders;
      pendingImportStats = stats;
      
      // Show import options modal with optimization stats
      const totalBookmarks = optimizedFolders.reduce((sum, f) => sum + f.sites.length, 0);
      let summaryText = `Found ${optimizedFolders.length} collection(s) with ${totalBookmarks} bookmark(s)`;
      
      if (stats.duplicatesRemoved > 0 || stats.urlsCleaned > 0) {
        summaryText += `\n\n✨ Optimized for sync:`;
        if (stats.duplicatesRemoved > 0) {
          summaryText += `\n  • Removed ${stats.duplicatesRemoved} duplicate bookmarks`;
        }
        if (stats.urlsCleaned > 0) {
          summaryText += `\n  • Cleaned ${stats.urlsCleaned} URLs`;
        }
        if (stats.emptyFoldersRemoved > 0) {
          summaryText += `\n  • Removed ${stats.emptyFoldersRemoved} empty folders`;
        }
        if (stats.foldersConsolidated > 0) {
          summaryText += `\n  • Merged ${stats.foldersConsolidated} duplicate collections`;
        }
      }
      
      document.getElementById('importSummary').textContent = summaryText;
      document.getElementById('importModal').classList.add('show');
      
    } catch (error) {
      console.error('Error parsing bookmarks:', error);
      showNotification('Error importing bookmarks: ' + error.message, 'error');
      document.getElementById('importInput').value = '';
    }
  };
  
  reader.onerror = function() {
    showNotification('Error reading file', 'error');
    document.getElementById('importInput').value = '';
  };
  
  reader.readAsText(file);
}

// Close import modal
function closeImportModal() {
  document.getElementById('importModal').classList.remove('show');
  pendingImport = null;
  pendingImportStats = null;
  document.getElementById('importInput').value = '';
}

// Process import with selected mode
async function processImport(mode) {
  if (!pendingImport) return;
  
  let addedCount = 0;
  
  if (mode === 'replace') {
    // Replace: Clear existing collections
    if (!confirm('This will DELETE all existing collections. Are you sure?')) {
      return;
    }
    folders = [];
    
    // Add all imported folders
    folders = pendingImport;
    addedCount = folders.reduce((sum, f) => sum + f.sites.length, 0);
    
  } else {
    // Add: Merge with existing collections
    pendingImport.forEach(importedFolder => {
      // Check if folder already exists
      const existing = folders.find(f => f.name === importedFolder.name);
      
      if (existing) {
        // Merge bookmarks into existing folder
        importedFolder.sites.forEach(site => {
          const exists = existing.sites.some(s => s.url === site.url);
          if (!exists) {
            existing.sites.push(site);
            addedCount++;
          }
        });
      } else {
        // Add as new folder
        folders.push(importedFolder);
        addedCount += importedFolder.sites.length;
      }
    });
  }
  
  console.log('🔄 About to save imported folders. Total folders:', folders.length);
  console.log('🔄 Folders structure:', folders);
  
  const storageType = await saveFolders();
  
  console.log('✅ Save completed. Closing modal and re-rendering...');
  closeImportModal();
  
  // Small delay to ensure storage is written
  await new Promise(resolve => setTimeout(resolve, 100));
  
  // Reload from storage to verify
  await loadFolders();
  renderFolders();
  
  let message = mode === 'replace' 
    ? `Imported ${addedCount} bookmark(s) (replaced all)`
    : `Added ${addedCount} bookmark(s)`;
  
  if (storageType === 'sync-compressed') {
    message += ' ✓ Syncing';
  } else if (storageType === 'sync-chunked') {
    message += ' ✓ Syncing (large collection)';
  } else if (storageType === 'indexeddb') {
    message += ' ⚠️ Too large to sync - saved locally only';
  }
  
  // Add optimization info if available
  if (pendingImportStats && pendingImportStats.duplicatesRemoved > 0) {
    message += ` (optimized: -${pendingImportStats.duplicatesRemoved} duplicates)`;
  }
  
  showNotification(message, 'success');
  pendingImportStats = null; // Clear stats after use
}

// Clean URL by removing tracking parameters
function cleanURL(url) {
  try {
    const urlObj = new URL(url);
    
    // List of tracking parameters to remove
    const trackingParams = [
      'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
      'fbclid', 'gclid', 'msclkid', 'mc_cid', 'mc_eid',
      '_ga', '_gl', 'ref', 'source', 'campaign_id', 'ad_id',
      'twclid', 'gbraid', 'wbraid'
    ];
    
    // Remove tracking parameters
    trackingParams.forEach(param => {
      urlObj.searchParams.delete(param);
    });
    
    return urlObj.toString();
  } catch (e) {
    return url; // Return original if invalid URL
  }
}

// Deduplicate and optimize imported data
function optimizeImportedData(importedFolders) {
  console.log('🔧 Optimizing imported data...');
  
  const urlMap = new Map(); // Track all URLs globally
  let originalSiteCount = 0;
  let duplicatesRemoved = 0;
  let urlsCleaned = 0;
  
  // Count original sites
  importedFolders.forEach(folder => {
    originalSiteCount += folder.sites.length;
  });
  
  const optimizedFolders = importedFolders.map(folder => {
    const uniqueSites = [];
    const seenInFolder = new Set();
    
    folder.sites.forEach(site => {
      // Clean the URL
      const cleanedUrl = cleanURL(site.url);
      if (cleanedUrl !== site.url) {
        urlsCleaned++;
        site.url = cleanedUrl;
      }
      
      // Check if we've seen this URL in this folder
      if (seenInFolder.has(cleanedUrl)) {
        duplicatesRemoved++;
        return;
      }
      
      // Check if URL exists globally
      if (urlMap.has(cleanedUrl)) {
        const existing = urlMap.get(cleanedUrl);
        // Keep the entry with the better title (longer, more descriptive)
        if (site.title.length > existing.title.length) {
          existing.title = site.title;
        }
        duplicatesRemoved++;
        return;
      }
      
      // Trim and clean title
      site.title = site.title.trim().substring(0, 200); // Limit title length
      
      seenInFolder.add(cleanedUrl);
      urlMap.set(cleanedUrl, site);
      uniqueSites.push(site);
    });
    
    return {
      ...folder,
      sites: uniqueSites
    };
  });
  
  // Remove empty folders
  const nonEmptyFolders = optimizedFolders.filter(folder => folder.sites.length > 0);
  const emptyFoldersRemoved = optimizedFolders.length - nonEmptyFolders.length;
  
  // Consolidate folders with same names
  const folderMap = new Map();
  nonEmptyFolders.forEach(folder => {
    if (folderMap.has(folder.name)) {
      // Merge sites into existing folder
      const existing = folderMap.get(folder.name);
      folder.sites.forEach(site => {
        // Only add if URL not already in merged folder
        if (!existing.sites.some(s => s.url === site.url)) {
          existing.sites.push(site);
        }
      });
    } else {
      folderMap.set(folder.name, folder);
    }
  });
  
  const finalFolders = Array.from(folderMap.values());
  const foldersConsolidated = nonEmptyFolders.length - finalFolders.length;
  
  const finalSiteCount = finalFolders.reduce((sum, f) => sum + f.sites.length, 0);
  
  console.log('✅ Optimization complete:');
  console.log(`   • Removed ${duplicatesRemoved} duplicate bookmarks`);
  console.log(`   • Cleaned ${urlsCleaned} URLs (removed tracking params)`);
  console.log(`   • Removed ${emptyFoldersRemoved} empty folders`);
  console.log(`   • Consolidated ${foldersConsolidated} duplicate folder names`);
  console.log(`   • ${originalSiteCount} → ${finalSiteCount} bookmarks (${((1 - finalSiteCount/originalSiteCount) * 100).toFixed(1)}% reduction)`);
  
  return {
    folders: finalFolders,
    stats: {
      original: originalSiteCount,
      final: finalSiteCount,
      duplicatesRemoved,
      urlsCleaned,
      emptyFoldersRemoved,
      foldersConsolidated
    }
  };
}

// Parse bookmark folders recursively
function parseFolderRecursive(dlElement, folders) {
  let currentDT = dlElement.firstElementChild;
  
  while (currentDT) {
    if (currentDT.tagName === 'DT') {
      // Check if this DT contains a folder (H3) or a bookmark (A)
      const h3 = currentDT.querySelector('H3');
      
      if (h3) {
        // This is a folder
        const folderName = h3.textContent.trim();
        const subDL = currentDT.querySelector('DL');
        
        if (subDL && folderName) {
          const newFolder = {
            id: generateId(),
            name: folderName,
            sites: [],
            createdAt: Date.now()
          };
          
          // Parse bookmarks in this folder
          parseBookmarksInDL(subDL, newFolder.sites);
          
          // Also check for subfolders
          const subFolders = [];
          parseFolderRecursive(subDL, subFolders);
          
          // Add folder if it has bookmarks
          if (newFolder.sites.length > 0) {
            folders.push(newFolder);
          }
          
          // Add subfolders
          folders.push(...subFolders);
        }
      }
    }
    
    currentDT = currentDT.nextElementSibling;
  }
}

// Parse bookmarks in a DL element
function parseBookmarksInDL(dlElement, sitesArray) {
  const links = dlElement.querySelectorAll(':scope > DT > A');
  
  links.forEach(link => {
    const url = link.getAttribute('HREF') || link.getAttribute('href');
    const title = link.textContent.trim();
    
    if (url && title) {
      sitesArray.push({
        id: generateId(),
        title: title,
        url: url,
        addedAt: Date.now()
      });
    }
  });
}

// Toggle preview mode
function togglePreviewMode() {
  isPreviewMode = !isPreviewMode;
  const btn = document.getElementById('togglePreviewBtn');
  
  if (isPreviewMode) {
    btn.classList.add('active');
  } else {
    btn.classList.remove('active');
  }
  
  // Re-render to show/hide previews
  renderFolders();
}

function showNotification(message, type = 'info') {
  // Simple notification - could be enhanced with a toast component
  const saveBtn = document.getElementById('saveTabBtn');
  const originalText = saveBtn.textContent;
  
  if (type === 'success') {
    saveBtn.textContent = '✓ ' + message;
    saveBtn.style.background = '#4caf50';
  } else if (type === 'error') {
    saveBtn.textContent = '✗ ' + message;
    saveBtn.style.background = '#f44336';
  } else if (type === 'warning') {
    saveBtn.textContent = '⚠ ' + message;
    saveBtn.style.background = '#ff9800';
  }
  
  setTimeout(() => {
    saveBtn.textContent = originalText;
    saveBtn.style.background = '';
  }, 2000);
}

