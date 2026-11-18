# Local font preview

The existing `Euphorigenic.otf` is already registered in `src/styles/fonts.css`.
To preview it, set `--font-display: "Euphorigenic";` on `:root` in `src/styles/tokens.css`. Vite hot reload updates the whole page. Restore the variable's fallback to return to the system stack.

For another font, put the file in this folder and add an `@font-face` declaration to `src/styles/fonts.css`:

```css
@font-face {
  font-family: "AVIS Trial";
  src: url("../assets/fonts/YourFont.woff2") format("woff2");
  font-display: swap;
}
```

Then set `--font-display: "AVIS Trial";` in `src/styles/tokens.css` to compare it across the page.
