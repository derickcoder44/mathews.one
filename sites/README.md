# Add your own site

Every folder in here is a website. A folder named `yourname` is served at
**https://yourname.mathews.one**. You don't need to install anything or know Git:
everything below happens on github.com in your browser.

Each folder is named after its address: `derick/` is Derick's own site,
`derick.mathews.one` (the only one that is a full project rather than plain files).
If the name you pick is already someone's address, the automatic check on your
pull request will tell you to choose another.

Using an AI coding agent? Point it at [`AGENTS.md`](../AGENTS.md) and tell it the
name you want; it has the same steps written for an agent.

## What you need

- A free GitHub account ([sign up](https://github.com/signup)).
- A name for your site: lowercase letters, digits and hyphens only, such as
  `yourname` or `the-smiths`. It becomes the first part of your address.

## Make the site

1. Open the starter page: [`_template/index.html`](_template/index.html). Click the
   **Raw** button and copy all of the text.
2. Come back to this `sites` folder, then click **Add file → Create new file**.
   GitHub will say it is making a copy ("fork") of the repository for you. That's expected; go ahead.
3. In the file name box type your name, a slash, and `index.html`, for example
   `yourname/index.html`. Typing the slash is what creates your folder.
4. Paste the starter text into the big box and change the words to your own.
5. Click **Commit changes…**, then **Propose changes**, then **Create pull request**.

That last button sends your site to Derick to look over. You can leave the
description empty.

To make it look nicer, repeat steps 1 to 5 with
[`_template/style.css`](_template/style.css), naming the file `yourname/style.css`.
To have your own "page not found" page, add a file named `yourname/404.html`; link
its files with a leading slash (`/style.css`). Without one, a missing page shows Derick's.
To add a photo, open your folder, choose **Add file → Upload files**, and refer to it
from the page the way the starter page shows.

## What happens next

- A check runs on your request within a few minutes. A green tick means the site
  is ready to publish; a red cross comes with a plain explanation of what to fix.
- Derick approves it. Until he does, nothing is published.
- About five minutes after that, your site is live at `https://yourname.mathews.one`.

## Changing it later

Open your file on github.com, click the pencil icon, edit, and propose the change
the same way. Every change goes through the same check and approval.

## Rules of the road

- Stay inside your own folder. A request that touches anything else gets flagged.
- Your folder needs an `index.html`; that is the page people see first.
- Plain files only: HTML, CSS, images, PDFs and so on. Nothing is built or run
  on a server, so there are no forms that save data and no databases.
- At most 300 files and 30 MB per site.
- Link between your own pages by file name, such as `about.html` or `photos/`.
- The repository is public, so don't put anything in your folder you wouldn't
  put on the open web.
