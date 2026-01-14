# Inspo - Inspiration Board

A clean, minimalist web app for storing and organizing your inspiration posts.

## Features

- **Add Inspiration Posts** - Save ideas, images, links, and notes
- **Rich Content** - Include titles, descriptions, images, and links
- **Tag System** - Organize with custom tags
- **Search** - Find inspiration quickly with real-time search
- **Clean UI** - Black and white design focused on your content
- **Local Storage** - All data saved in your browser

## Usage

### Getting Started

1. Open `index.html` in your browser
2. Click "+ New Post" to add your first inspiration
3. Fill in the details and save

### Adding a Post

- **Title** - Give your inspiration a name
- **Content** - Write details, notes, or ideas
- **Link** - Add a URL for reference (optional)
- **Image** - Add an image URL to visualize it (optional)
- **Tags** - Add comma-separated tags for organization

### Managing Posts

- **Click a post** - View and edit full details
- **Edit** - Click the Edit button to modify
- **Delete** - Remove posts you no longer need
- **Link** - Quick access to external links
- **Search** - Find posts by title, content, or tags

## File Structure

```
inspo/
├── index.html    # Main HTML structure
├── style.css     # Styling
├── app.js        # Application logic
└── README.md     # This file
```

## Storage

All data is stored locally in your browser using `localStorage`. Your inspiration posts stay private and don't require an internet connection.

## Customization

### Change Theme Colors

Edit `style.css`:
```css
.btn-add {
  background: #000;  /* Change button color */
}

.search-input:focus {
  border-color: #000;  /* Change accent color */
}
```

### Add More Fields

Edit `index.html` to add new input fields, then update `app.js` to handle the new data.

## Browser Compatibility

Works in all modern browsers:
- Chrome
- Firefox
- Safari
- Edge

## Future Enhancements

Potential features:
- Image upload support
- Export/import functionality
- Multiple boards
- Dark mode
- Drag-and-drop reordering
- Favorites/pinning

---

**Start collecting inspiration today!** 📌

