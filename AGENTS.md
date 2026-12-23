# Instructions for AI agents

This repository hosts `derick.mathews.one` and guest sites at `<name>.mathews.one`.
Every folder in `sites/` is one site, named after its subdomain.

## Adding a new site for someone

This is the common request: "make me a site at `<name>.mathews.one`".

1. **Pick the name with the person.** Lowercase letters, digits and hyphens, at most
   32 characters, not starting or ending with a hyphen. Not `derick`, `www`, `mail`,
   `api` or `admin`, and not a folder that already exists in `sites/`.
2. **Work in a fork, on a branch.** You cannot push to this repository.
   ```sh
   gh repo fork derickcoder44/mathews.one --clone && cd mathews.one
   git checkout -b add-<name>
   ```
3. **Create `sites/<name>/`** with at least an `index.html`. Start from
   `sites/_template/` (`index.html`, `style.css`) and replace the content.
4. **Open a pull request** against `main` that changes only files inside
   `sites/<name>/`. Say in the description who the site is for.
   ```sh
   git add sites/<name> && git commit -m "Add <name>.mathews.one"
   git push -u origin add-<name>
   gh pr create --repo derickcoder44/mathews.one --fill
   ```
5. **Read the `Check` result** on the pull request and fix what it reports. Then stop:
   the owner reviews and merges. The site is live a few minutes after the merge.

### What a guest site can be

- Plain static files, served exactly as committed: HTML, CSS, JavaScript, images, fonts.
  There is no build step. If you use a framework, commit its built output, not its source.
- At most 300 files and 30 MB in total. No symbolic links.
- `sites/<name>/photos/index.html` is served at `/photos/`. A missing page shows the
  site's own `sites/<name>/404.html` if there is one, otherwise the owner's 404 page.
  In a `404.html`, link files from the root (`/style.css`, not `style.css`), because it
  is shown at whatever address was not found.
- Use relative links (`style.css`, `photos/a.jpg`), so the folder works wherever it is opened.
- Do not include secrets, private information about anyone, trackers, or anything that
  pretends to be another person or organization. The owner reviews everything before it is published.

### Check it before opening the pull request

```sh
python3 -m http.server --directory sites/<name> 8000   # then open http://localhost:8000
```

To run the same validation as the pull-request check (optional, needs Node 22):

```sh
(cd sites/derick && npm ci && npm run build)
(cd infra && npm ci --ignore-scripts && HOSTED_ZONE_ID=Z0000000000000000000 CDK_DEFAULT_ACCOUNT=111111111111 npx cdk synth --quiet)
```

It names the folder and the problem in plain words if something is wrong.

## Do not

- Change anything outside `sites/<name>/` for a guest-site request. That includes
  `sites/derick/` (the owner's own site), `infra/`, `tools/` and `.github/`.
- Edit another person's folder.
- Try to deploy. Only a merge to `main` deploys, and only the owner merges.

## Changing an existing guest site

Same flow: a branch in a fork, changes only inside that site's folder, a pull request.

## Working on the rest of the repository

Only at the owner's request. `README.md` describes the layout, the deployment and its
limits; `sites/README.md` is the same guest-site guide written for people using the
GitHub website by hand.
