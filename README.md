# mathews.one

My personal site, at [derick.mathews.one](https://derick.mathews.one): a single page with live WebGL scenes of things I have built. Vite and three.js, no framework.

```sh
cd sites/derick
npm install
npm run dev      # http://localhost:5173
npm run build    # writes dist/
```

## Where things go

| Path | What it is | Served at |
| --- | --- | --- |
| `sites/derick/` | My site. A Vite project (`index.html`, `404.html`, `src/`, `public/`), built into `sites/derick/dist/`. | `derick.mathews.one` |
| `sites/<name>/` | A guest site: plain files, served as they are. | `<name>.mathews.one` |
| `sites/_template/` | The starter page a guest copies. Not served. | |
| `AGENTS.md` | How an AI agent adds a guest site. | |
| `infra/` | The AWS side (CDK). | |
| `tools/` | Scripts the workflows run: the live check and the taken-name check. | |
| `.github/workflows/` | `deploy.yml` on pushes to `main`, `check.yml` on pull requests. | |

Every site is a folder in `sites/` named after its subdomain. Mine is the only one that is built before it is published; the others are uploaded untouched.

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`, which builds the site and runs `cdk deploy`. All of the AWS side is in `infra/` (CDK, TypeScript):

- `MathewsOneCert` (us-east-1): the TLS certificate. CloudFront only takes certificates from that region.
- `MathewsOneSite` (us-west-2): a private S3 bucket behind CloudFront, the DNS records, and the upload of `sites/derick/dist/`. The pipeline deploys both of these.
- `MathewsOneCert-guests` and `MathewsOneSite-guests`: one wildcard certificate and one bucket and CloudFront distribution for every guest site (see below). The pipeline deploys these too.
- `MathewsOneCert-apex` and `MathewsOneSite-apex`: `mathews.one` and `www.mathews.one` redirect to `derick.mathews.one`. The pipeline deploys these too.
- `MathewsOneGithubDeploy`: the role GitHub Actions assumes, and the policy that limits what a deployment may touch. Deployed by hand.

There are no AWS keys in GitHub. The workflow gets a short-lived OIDC token from GitHub, and the role only accepts tokens issued for this repository's `main` branch. The role can only assume the CDK deploy and file-publishing roles, and is limited in four further ways:

- CloudFormation runs with `mathews-one-cdk-execution` rather than administrator access.
- The deploy role may only touch the site stacks, main and guest (`infra/bootstrap-template.yaml` is CDK's bootstrap template with that one change).
- Every role inside those stacks must carry the `mathews-one-helper-boundary` permissions boundary, so a deployment cannot create a role more powerful than the helpers need.
- DNS changes are limited to the main site's name, the guest sites' `*.mathews.one` wildcard, and the two certificates' validation records.

The workflow builds the site in one job and deploys it in another, so only the deploy job can ask for AWS credentials. Actions are pinned to commits.

The workflow reads two repository secrets, `AWS_DEPLOY_ROLE_ARN` and `HOSTED_ZONE_ID`. Neither is a key; they are secrets so GitHub masks the account and zone ids in the public run logs.

After deploying, the workflow runs `tools/smoke.sh` against the live site: every built file must be served byte for byte, and the 404 page, the https redirect, the security headers and the guest sites must behave. If that check fails, the workflow rebuilds the commit that was live before the push and deploys it again.

## Guest sites

Every folder in `sites/` is served at `<folder>.mathews.one`: `sites/yourname/` is `https://yourname.mathews.one`. Adding a site is adding a folder in a pull request; [`sites/README.md`](sites/README.md) walks a newcomer through it in the browser. The pull-request check refuses a new folder whose address is already answering with something else, whatever is hosting it (`tools/taken.sh` asks the live address).

- One distribution answers for `*.mathews.one` and a small CloudFront function picks the folder from the address, so a new site needs no new AWS resources and no change to the pipeline's permissions.
- Names with their own DNS records (`derick`, anything set up separately) are untouched, because a specific record wins over the wildcard. A missing page on a guest site shows that site's own `404.html` if it has one and my 404 page otherwise; so does any name under `mathews.one` that nobody has claimed.
- Pull requests run the `Check` workflow, which has no AWS access or secrets. It validates each folder (name, `index.html`, size), builds everything, and flags changes outside a guest folder. Nothing is published until the pull request is merged.

### One-time setup, with admin credentials

```sh
cd infra && npm install
export HOSTED_ZONE_ID=<Route 53 zone id for mathews.one>
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

npx cdk bootstrap aws://$ACCOUNT/us-east-1
npx cdk deploy MathewsOneGithubDeploy
# Narrow what CloudFormation may do from then on:
npx cdk bootstrap aws://$ACCOUNT/us-east-1 aws://$ACCOUNT/us-west-2 \
  --template bootstrap-template.yaml \
  --cloudformation-execution-policies arn:aws:iam::$ACCOUNT:policy/mathews-one-cdk-execution
```

To change `MathewsOneGithubDeploy` later, bootstrap us-east-1 again without `--template` and with `--cloudformation-execution-policies arn:aws:iam::aws:policy/AdministratorAccess`, deploy it, then narrow it again with the command above.
