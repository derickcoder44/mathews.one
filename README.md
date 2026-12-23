# mathews.one

My personal site, at [derick.mathews.one](https://derick.mathews.one): a single page with live WebGL scenes of things I have built. Vite and three.js, no framework.

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # writes dist/
```

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`, which builds the site and runs `cdk deploy`. All of the AWS side is in `infra/` (CDK, TypeScript):

- `MathewsOneCert` (us-east-1): the TLS certificate. CloudFront only takes certificates from that region.
- `MathewsOneSite` (us-west-2): a private S3 bucket behind CloudFront, the DNS records, and the upload of `dist/`. The pipeline deploys both of these.
- `MathewsOneGithubDeploy`: the role GitHub Actions assumes, and the policy that limits what a deployment may touch. Deployed by hand.

There are no AWS keys in GitHub. The workflow gets a short-lived OIDC token from GitHub, and the role only accepts tokens issued for this repository's `main` branch. The role can only assume the CDK deploy and file-publishing roles, and is limited in four further ways:

- CloudFormation runs with `mathews-one-cdk-execution` rather than administrator access.
- The deploy role may only touch the two site stacks (`infra/bootstrap-template.yaml` is CDK's bootstrap template with that one change).
- Every role inside those stacks must carry the `mathews-one-helper-boundary` permissions boundary, so a deployment cannot create a role more powerful than the helpers need.
- DNS changes are limited to the site's own name and its certificate's validation record.

The workflow builds the site in one job and deploys it in another, so only the deploy job can ask for AWS credentials. Actions are pinned to commits.

The workflow reads two repository secrets, `AWS_DEPLOY_ROLE_ARN` and `HOSTED_ZONE_ID`. Neither is a key; they are secrets so GitHub masks the account and zone ids in the public run logs.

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
