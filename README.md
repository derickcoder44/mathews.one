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

There are no AWS keys in GitHub. The workflow gets a short-lived OIDC token from GitHub, and the role only accepts tokens issued for this repository's `main` branch. The role can only assume the CDK bootstrap roles, and CloudFormation runs with `mathews-one-cdk-execution` rather than administrator access.

The workflow reads two repository variables (neither is a secret): `AWS_DEPLOY_ROLE_ARN` and `HOSTED_ZONE_ID`.

### One-time setup, with admin credentials

```sh
cd infra && npm install
export HOSTED_ZONE_ID=<Route 53 zone id for mathews.one>
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

npx cdk bootstrap aws://$ACCOUNT/us-east-1
npx cdk deploy MathewsOneGithubDeploy
# Narrow what CloudFormation may do from then on:
npx cdk bootstrap aws://$ACCOUNT/us-east-1 aws://$ACCOUNT/us-west-2 \
  --cloudformation-execution-policies arn:aws:iam::$ACCOUNT:policy/mathews-one-cdk-execution
```

To change `MathewsOneGithubDeploy` later, bootstrap again with `--cloudformation-execution-policies arn:aws:iam::aws:policy/AdministratorAccess`, deploy it, then narrow it again.
