// Storage key
const STORAGE_KEY = 'inspo_images';

// State
let images = [];
let currentImageId = null;
let searchQuery = '';
let currentFilter = 'all';

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadImages();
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
  
  // Paste functionality
  document.addEventListener('paste', (e) => {
    const items = e.clipboardData.items;
    
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const blob = items[i].getAsFile();
        handlePastedImage(blob);
      }
    }
  });
}

// Handle file uploads
function handleFiles(files) {
  Array.from(files).forEach(file => {
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      
      reader.onload = (e) => {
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
        
        images.unshift(newImage);
        saveImages();
        renderImages();
        showNotification('Image added!');
      };
      
      reader.readAsDataURL(file);
    }
  });
}

// Handle pasted images
function handlePastedImage(blob) {
  const reader = new FileReader();
  
  reader.onload = (e) => {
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
    
    images.unshift(newImage);
    saveImages();
    renderImages();
    showNotification('Image pasted!');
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

// Load images from localStorage
function loadImages() {
  const stored = localStorage.getItem(STORAGE_KEY);
  images = stored ? JSON.parse(stored) : [];
}

// Save images to localStorage
function saveImages() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(images));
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
function saveCurrentImageData() {
  if (!currentImageId) return;
  
  const image = images.find(img => img.id === currentImageId);
  if (!image) return;
  
  image.title = document.getElementById('imageTitle').value.trim();
  image.notes = document.getElementById('imageNotes').value.trim();
  
  const tagsInput = document.getElementById('imageTags').value.trim();
  image.tags = tagsInput ? tagsInput.split(',').map(t => t.trim()).filter(t => t) : [];
  
  image.updatedAt = Date.now();
  
  saveImages();
  renderImages();
}

// Toggle favorite
function toggleFavorite() {
  if (!currentImageId) return;
  
  const image = images.find(img => img.id === currentImageId);
  if (!image) return;
  
  image.favorite = !image.favorite;
  
  const favBtn = document.getElementById('toggleFavorite');
  favBtn.textContent = image.favorite ? '⭐ Unfavorite' : '⭐ Favorite';
  
  saveImages();
  renderImages();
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
function deleteImage() {
  if (!currentImageId) return;
  
  if (!confirm('Are you sure you want to delete this image?')) return;
  
  images = images.filter(img => img.id !== currentImageId);
  saveImages();
  closeImageModal();
  renderImages();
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
