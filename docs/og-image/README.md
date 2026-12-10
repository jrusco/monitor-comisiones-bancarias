# Link preview image

`/og-image.png` is the picture WhatsApp, LinkedIn, X and Facebook show when someone shares the site (`og:image` and `twitter:image` in `index.html`). It is a screenshot of [`og-image.html`](og-image.html).

It shows no rates and no ranking on purpose, so the weekly fee update cannot make it wrong (issue 65). Change it when the design or the list of providers changes.

To regenerate it, from the repository root:

```sh
google-chrome --headless=new --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1200,630 --screenshot=og-image.png "file://$PWD/docs/og-image/og-image.html"
```

On a Mac, use `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"` in place of `google-chrome`. Keep the output at 1200×630 and under 1 MB. `node --test scripts/og-image.test.js` checks both, and that the template has no percentages.

Platforms cache previews. After deploying a new image, refresh it in the [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) and the [LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/).
