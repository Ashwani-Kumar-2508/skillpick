# Publish the static site

## Preview locally

From the repository root on a branch containing the site, run this with Python 3.7 or newer:

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

Open [the local preview](http://127.0.0.1:8000/). Keep the terminal open and press Ctrl+C to stop. On systems where Python is named `python3`, use that command instead. If port 8000 is busy, change it in both places.

Serve only the public site directory. Opening index.html directly can block the playground's request for examples.json. No build, npm install, catalog or API keys are required.

## Refresh examples

The playground runs in the browser. It contains recorded results from preview.3. To refresh, run each query with `skillpick --json search` and compare ranking, reasons, warnings and link flags. Keep guide bodies out of the site.

For the repository owner, after review:

1. Verify the project URL in site/index.html, sitemap.xml and robots.txt. If using a custom domain update those URLs together.
2. Copy docs/pages.yml.example to .github/workflows/pages.yml in a workflow-authorized commit. Review the pinned action versions and merge on main. No external secrets are required.
3. In Settings → Pages choose GitHub Actions. Restrict the github-pages environment to main. In Actions, run Publish Skillpick site from main and verify the deployment URL.
4. Check navigation, screenshots, metadata, network requests, clipboard and keyboard behavior on HTTPS before adding the link to About or README. Project-level robots.txt does not control the entire github.io host. Submit the sitemap only with verified site ownership.
5. To roll back, redeploy a reviewed revert from main or unpublish the site in Pages settings.
