// IndexedDB setup
const DB_NAME = 'InspoImagesDB';
const DB_VERSION = 1;
const STORE_NAME = 'images';
let db = null;

// State
let images = [];
let currentImageId = null;
let searchQuery = '';
let currentFilter = 'all';

// Initialize IndexedDB
async function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };
    
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const objectStore = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        objectStore.createIndex('createdAt', 'createdAt', { unique: false });
        objectStore.createIndex('favorite', 'favorite', { unique: false });
      }
    };
  });
}

// Migrate from localStorage to IndexedDB if needed
async function migrateFromLocalStorage() {
  const LEGACY_KEY = 'inspo_images';
  const legacyData = localStorage.getItem(LEGACY_KEY);
  
  if (!legacyData) return;
  
  try {
    const oldImages = JSON.parse(legacyData);
    console.log(`Migrating ${oldImages.length} images from localStorage to IndexedDB...`);
    
    for (const image of oldImages) {
      await saveImage(image);
    }
    
    // Remove old data after successful migration
    localStorage.removeItem(LEGACY_KEY);
    console.log('Migration completed successfully!');
  } catch (error) {
    console.error('Error migrating data:', error);
  }
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
  await initDB();
  await migrateFromLocalStorage();
  await loadImages();
  setupEventListeners();
  renderImages();
});

// Event Listeners
function setupEventListeners() {
  const dropZone = document.getElementById('dropZone');
  const fileInput = document.getElementById('fileInput');
  const uploadBtn = document.getElementById('uploadBtn');
  
  // Upload button
  uploadBtn.addEventListener('click', () => fileInput.click());
  
  // File input change
  fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
  });
  
  // Drop zone click
  dropZone.addEventListener('click', (e) => {
    if (!e.target.closest('.expand-btn')) {
      fileInput.click();
    }
  });
  
  // Expand/collapse drop zone
  document.getElementById('expandDropZone').addEventListener('click', (e) => {
    e.stopPropagation();
    dropZone.classList.toggle('collapsed');
    dropZone.classList.toggle('expanded');
  });
  
  // Drag and drop
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });
  
  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
  });
  
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    handleFiles(e.dataTransfer.files);
  });
  
  // Modal controls
  document.getElementById('closeModal').addEventListener('click', closeImageModal);
  document.getElementById('modalOverlay').addEventListener('click', closeImageModal);
  
  // Image actions
  document.getElementById('toggleFavorite').addEventListener('click', toggleFavorite);
  document.getElementById('downloadImage').addEventListener('click', downloadImage);
  document.getElementById('deleteImage').addEventListener('click', deleteImage);
  
  // Save on input change
  document.getElementById('imageTitle').addEventListener('blur', saveCurrentImageData);
  document.getElementById('imageNotes').addEventListener('blur', saveCurrentImageData);
  document.getElementById('imageTags').addEventListener('blur', saveCurrentImageData);
  
  // Search
  const searchInput = document.getElementById('searchInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    clearSearchBtn.style.display = searchQuery ? 'flex' : 'none';
    renderImages();
  });
  
  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.style.display = 'none';
    renderImages();
  });
  
  // Filter tabs
  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentFilter = tab.getAttribute('data-filter');
      renderImages();
    });
  });
  
  // Paste functionality - works anywhere on the page
  window.addEventListener('paste', (e) => {
    // Don't intercept paste if user is typing in an input/textarea
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
      return;
    }
    
    const items = e.clipboardData?.items;
    if (!items) return;
    
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        e.preventDefault();
        const blob = items[i].getAsFile();
        if (blob) {
          handlePastedImage(blob);
        }
        break;
      }
    }
  }, true); // Use capture phase to catch event early
}

// Handle file uploads
function handleFiles(files) {
  Array.from(files).forEach(file => {
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      
      reader.onload = async (e) => {
        const newImage = {
          id: generateId(),
          data: e.target.result, // Base64 image data
          title: file.name.replace(/\.[^/.]+$/, ''), // Remove extension
          notes: '',
          tags: [],
          favorite: false,
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        
        try {
          await saveImage(newImage);
          images.unshift(newImage);
          renderImages();
          showNotification('Image added!');
        } catch (error) {
          console.error('Error saving image:', error);
          showNotification('Error saving image');
        }
      };
      
      reader.readAsDataURL(file);
    }
  });
}

// Handle pasted images
function handlePastedImage(blob) {
  const reader = new FileReader();
  
  reader.onload = async (e) => {
    const newImage = {
      id: generateId(),
      data: e.target.result,
      title: 'Pasted Image ' + new Date().toLocaleString(),
      notes: '',
      tags: [],
      favorite: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    
    try {
      await saveImage(newImage);
      images.unshift(newImage);
      renderImages();
      showNotification('Image pasted!');
    } catch (error) {
      console.error('Error saving pasted image:', error);
      showNotification('Error saving image');
    }
  };
  
  reader.readAsDataURL(blob);
}

// Show notification
function showNotification(message) {
  const notification = document.createElement('div');
  notification.className = 'notification';
  notification.textContent = message;
  document.body.appendChild(notification);
  
  setTimeout(() => {
    notification.classList.add('show');
  }, 10);
  
  setTimeout(() => {
    notification.classList.remove('show');
    setTimeout(() => notification.remove(), 300);
  }, 2000);
}

// Load images from IndexedDB
async function loadImages() {
  if (!db) await initDB();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readonly');
    const objectStore = transaction.objectStore(STORE_NAME);
    const request = objectStore.getAll();
    
    request.onsuccess = () => {
      images = request.result || [];
      // Sort by createdAt descending (newest first)
      images.sort((a, b) => b.createdAt - a.createdAt);
      resolve();
    };
    request.onerror = () => reject(request.error);
  });
}

// Save single image to IndexedDB
async function saveImage(image) {
  if (!db) await initDB();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const objectStore = transaction.objectStore(STORE_NAME);
    const request = objectStore.put(image);
    
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// Delete image from IndexedDB
async function deleteImageFromDB(imageId) {
  if (!db) await initDB();
  
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const objectStore = transaction.objectStore(STORE_NAME);
    const request = objectStore.delete(imageId);
    
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// Render images grid
function renderImages() {
  const grid = document.getElementById('imagesGrid');
  const emptyState = document.getElementById('emptyState');
  
  if (images.length === 0) {
    grid.innerHTML = '';
    emptyState.classList.add('show');
    return;
  }
  
  emptyState.classList.remove('show');
  
  // Filter images
  let filteredImages = images;
  
  // Apply filter
  if (currentFilter === 'favorites') {
    filteredImages = images.filter(img => img.favorite);
  } else if (currentFilter === 'recent') {
    filteredImages = [...images].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
  }
  
  // Apply search
  if (searchQuery) {
    filteredImages = filteredImages.filter(img =>
      img.title.toLowerCase().includes(searchQuery) ||
      img.notes.toLowerCase().includes(searchQuery) ||
      img.tags.some(tag => tag.toLowerCase().includes(searchQuery))
    );
  }
  
  if (filteredImages.length === 0) {
    grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #999;">No images found</div>';
    return;
  }
  
  grid.innerHTML = filteredImages.map(img => `
    <div class="image-card" onclick="openImageModal('${img.id}')">
      <img src="${img.data}" alt="${escapeHtml(img.title)}">
      ${img.favorite ? '<div class="favorite-badge">⭐</div>' : ''}
      <div class="image-overlay">
        ${img.title ? `<div class="image-title">${escapeHtml(img.title)}</div>` : ''}
        ${img.tags.length > 0 ? `
          <div class="image-tags">
            ${img.tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}
          </div>
        ` : ''}
      </div>
    </div>
  `).join('');
}

// Open image modal
window.openImageModal = function(imageId) {
  const image = images.find(img => img.id === imageId);
  if (!image) return;
  
  currentImageId = imageId;
  
  document.getElementById('modalImage').src = image.data;
  document.getElementById('imageTitle').value = image.title || '';
  document.getElementById('imageNotes').value = image.notes || '';
  document.getElementById('imageTags').value = image.tags.join(', ');
  
  // Update favorite button
  const favBtn = document.getElementById('toggleFavorite');
  favBtn.textContent = image.favorite ? '⭐ Unfavorite' : '⭐ Favorite';
  
  document.getElementById('imageModal').classList.add('show');
};

// Close image modal
function closeImageModal() {
  saveCurrentImageData();
  document.getElementById('imageModal').classList.remove('show');
  currentImageId = null;
}

// Save current image data
async function saveCurrentImageData() {
  if (!currentImageId) return;
  
  const image = images.find(img => img.id === currentImageId);
  if (!image) return;
  
  image.title = document.getElementById('imageTitle').value.trim();
  image.notes = document.getElementById('imageNotes').value.trim();
  
  const tagsInput = document.getElementById('imageTags').value.trim();
  image.tags = tagsInput ? tagsInput.split(',').map(t => t.trim()).filter(t => t) : [];
  
  image.updatedAt = Date.now();
  
  try {
    await saveImage(image);
    renderImages();
  } catch (error) {
    console.error('Error updating image:', error);
  }
}

// Toggle favorite
async function toggleFavorite() {
  if (!currentImageId) return;
  
  const image = images.find(img => img.id === currentImageId);
  if (!image) return;
  
  image.favorite = !image.favorite;
  
  const favBtn = document.getElementById('toggleFavorite');
  favBtn.textContent = image.favorite ? '⭐ Unfavorite' : '⭐ Favorite';
  
  try {
    await saveImage(image);
    renderImages();
  } catch (error) {
    console.error('Error toggling favorite:', error);
  }
}

// Download image
function downloadImage() {
  if (!currentImageId) return;
  
  const image = images.find(img => img.id === currentImageId);
  if (!image) return;
  
  const link = document.createElement('a');
  link.href = image.data;
  link.download = (image.title || 'inspo-image') + '.png';
  link.click();
}

// Delete image
async function deleteImage() {
  if (!currentImageId) return;
  
  if (!confirm('Are you sure you want to delete this image?')) return;
  
  try {
    await deleteImageFromDB(currentImageId);
    images = images.filter(img => img.id !== currentImageId);
    closeImageModal();
    renderImages();
    showNotification('Image deleted');
  } catch (error) {
    console.error('Error deleting image:', error);
    showNotification('Error deleting image');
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
