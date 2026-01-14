# Collections - Chrome Extension

A beautiful Chrome extension that helps you organize your favorite websites into customizable collections.

## Important Notes

⚠️ **Independent Storage**: This extension uses its own storage system and does **NOT** read from or sync with Chrome's built-in bookmarks or any "starred" folders. All collections are synced across your devices using `chrome.storage.sync` when you're signed into Chrome.

## Features

- **Create Custom Collections** - Organize sites into named collections
- **Quick Save** - Save the current tab to any collection with one click
- **Beautiful UI** - Clean black and white interface with smooth animations
- **Sync Across Devices** - Collections sync across all your devices when signed into Chrome
- **Fast & Lightweight** - No external dependencies, pure vanilla JavaScript

## Installation

### Load Unpacked Extension (Development)

1. **Open Chrome Extensions**:
   - Navigate to `chrome://extensions/`
   - Enable "Developer mode" (toggle in top right)

2. **Load the Extension**:
   - Click "Load unpacked"
   - Select the `extension` folder
   - The extension icon should appear in your toolbar!

3. **Start Using**:
   - Click the extension icon
   - Click "+ New Collection" to create your first collection
   - Save your current tab to any collection

## Usage

### Creating a Collection

1. Click the extension icon in your toolbar
2. Click the "+ New Collection" button in the header
3. Enter a collection name
4. Click "Save Collection"

### Saving a Site

1. Navigate to the website you want to save
2. Click the extension icon
3. Select a collection from the dropdown
4. Click "Save"

### Managing Collections

- **Expand/Collapse**: Click on collection name to view saved sites
- **Edit Collection**: Click the "Edit" button to rename the collection
- **Delete Collection**: Click the "Delete" button (this will delete all sites in the collection)
- **Open Site**: Click on any saved site to open it in a new tab
- **Remove Site**: Click the "Remove" button next to a site to remove it from the collection

## File Structure

```
extension/
├── manifest.json          # Extension configuration
├── popup.html            # Main UI interface
├── popup.css             # Styling
├── popup.js              # Logic and functionality
├── icons/                # Extension icons
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
└── README.md            # This file
```

## Technical Details

- **Manifest Version**: 3 (latest Chrome extension format)
- **Permissions**: `storage`, `activeTab`, `tabs`
- **Storage**: Uses `chrome.storage.sync` API to sync across devices (independent from Chrome bookmarks)
- **Framework**: Vanilla JavaScript (no dependencies)
- **Styling**: Clean black and white CSS with smooth animations
- **Sync Limits**: 100KB total storage, 8KB per item (sufficient for hundreds of collections)

## Storage & Sync

The extension stores all data under the key `'collections'` in `chrome.storage.sync`. This:
- **Syncs automatically** across all devices where you're signed into Chrome
- Is **completely separate** from Chrome's bookmark system
- Requires you to be signed into your Chrome profile
- Has a storage limit of 100KB (enough for hundreds of sites)

## Customization

### Change Color Theme

Edit `popup.css` to modify colors. Current theme is black and white:
```css
header {
  background: #000;  /* Header background */
}
.btn-primary {
  background: #000;  /* Primary button color */
}
```

## Browser Compatibility

- Chrome (Manifest V3)
- Edge (Chromium-based)
- Brave
- Other Chromium-based browsers

## Privacy

- **No tracking**: This extension doesn't collect any data
- **Chrome Sync**: Data syncs through Chrome's built-in sync (encrypted by Google)
- **No external servers**: No third-party servers or tracking
- **No analytics**: Zero tracking or telemetry
- **Independent**: Does not access or modify Chrome bookmarks

## Future Enhancements

Potential features for future versions:
- Import/export collections
- Search functionality
- Keyboard shortcuts
- Drag-and-drop reordering
- Custom collection colors
- Tags and categories
- Optional sync capability

## Troubleshooting

**If you see errors:**
- Make sure all files are in the correct folder structure
- Check that the `icons` folder contains all 4 PNG files
- Click the "Reload" button on the extension card to refresh it

**If the icon doesn't appear:**
- Click the puzzle piece icon in your Chrome toolbar
- Find "Collections" and click the pin icon to make it visible

**About Chrome Bookmarks:**
- This extension does NOT sync with Chrome bookmarks
- It creates its own independent storage system
- Use Chrome's built-in bookmark manager if you want bookmark integration

---

**Created for better bookmark organization**
