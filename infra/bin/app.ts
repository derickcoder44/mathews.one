#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { IConstruct } from 'constructs';
import { CertificateStack } from '../lib/certificate-stack';
import { BOUNDARY_NAME, GithubDeployStack } from '../lib/github-deploy-stack';
import { RedirectStack } from '../lib/redirect-stack';
import { GuestSitesStack } from '../lib/guest-sites-stack';
import { SiteStack } from '../lib/site-stack';
import { listGuestSites } from '../lib/sites';

const app = new cdk.App();

// The site lives in us-west-2 (Oregon). Its certificate has to be in us-east-1,
// the only region CloudFront takes certificates from; the deploy role is IAM,
// which is global, and its stack sits in us-east-1 as well.
const account = process.env.CDK_DEFAULT_ACCOUNT;
const virginia = { account, region: 'us-east-1' };
const oregon = { account, region: 'us-west-2' };
const domainName: string = app.node.tryGetContext('domainName');
const zoneName: string = app.node.tryGetContext('zoneName');
const githubRepo: string = app.node.tryGetContext('githubRepo');

// Deployed once by hand, by someone with admin rights. It creates the role
// GitHub Actions assumes; no AWS keys are ever stored in GitHub.
const hostedZoneId: string | undefined = process.env.HOSTED_ZONE_ID ?? app.node.tryGetContext('hostedZoneId');
if (!hostedZoneId) throw new Error(`Set HOSTED_ZONE_ID (or -c hostedZoneId=...) to the Route 53 zone for ${domainName}`);

new GithubDeployStack(app, 'MathewsOneGithubDeploy', {
  env: virginia,
  githubRepo,
  domainName,
  zoneName,
  githubSubjectPrefix: app.node.tryGetContext('githubSubjectPrefix'),
  hostedZoneId,
  deployRegions: [virginia.region, oregon.region],
  stackPrefixes: ['MathewsOneSite', 'MathewsOneCert'],
});

// Deployed by the pipeline on every push to main. Their helper roles are all capped
// by the boundary the stack above defines; CloudFormation refuses to make one without it.
const boundary = cdk.PermissionsBoundary.fromName(BOUNDARY_NAME);
// The stack-level setting misses the roles CDK adds late (the ones that pass the
// certificate's ARN between regions), so this puts the boundary on every role there is.
class BoundEveryRole implements cdk.IAspect {
  visit(node: IConstruct) {
    if (cdk.CfnResource.isCfnResource(node) && node.cfnResourceType === 'AWS::IAM::Role') {
      node.addPropertyOverride('PermissionsBoundary', `arn:aws:iam::${cdk.Stack.of(node).account}:policy/${BOUNDARY_NAME}`);
    }
  }
}
const certStack = new CertificateStack(app, 'MathewsOneCert', {
  env: virginia,
  permissionsBoundary: boundary,
  crossRegionReferences: true,
  domainName,
  zoneName,
  hostedZoneId,
});
const { certificate } = certStack;
const siteStack = new SiteStack(app, 'MathewsOneSite', {
  env: oregon,
  permissionsBoundary: boundary,
  crossRegionReferences: true,
  domainName,
  zoneName,
  hostedZoneId, // not a secret, but kept out of the repo: the pipeline passes it in
  certificate,
});
// The guest sites: every folder in sites/, served at <folder>.mathews.one by one
// shared distribution. listGuestSites() refuses folders that cannot be published.
listGuestSites();
const guestCert = new CertificateStack(app, 'MathewsOneCert-guests', {
  env: virginia,
  permissionsBoundary: boundary,
  crossRegionReferences: true,
  domainName: `*.${zoneName}`,
  zoneName,
  hostedZoneId,
});
const guestSites = new GuestSitesStack(app, 'MathewsOneSite-guests', {
  env: oregon,
  permissionsBoundary: boundary,
  crossRegionReferences: true,
  zoneName,
  hostedZoneId,
  certificate: guestCert.certificate,
});
// The bare domain and www have nothing of their own, so they go to the main site.
const apexCert = new CertificateStack(app, 'MathewsOneCert-apex', {
  env: virginia,
  permissionsBoundary: boundary,
  crossRegionReferences: true,
  domainName: zoneName,
  alsoFor: [`www.${zoneName}`],
  zoneName,
  hostedZoneId,
});
const apexRedirect = new RedirectStack(app, 'MathewsOneSite-apex', {
  env: oregon,
  permissionsBoundary: boundary,
  crossRegionReferences: true,
  fromNames: [zoneName, `www.${zoneName}`],
  toName: domainName,
  zoneName,
  hostedZoneId,
  certificate: apexCert.certificate,
});
const pipelineStacks: cdk.Stack[] = [certStack, siteStack, guestCert, guestSites, apexCert, apexRedirect];
for (const stack of pipelineStacks) cdk.Aspects.of(stack).add(new BoundEveryRole());

app.synth();
app.synth({ force: true }); // a second pass, so the aspect reaches the roles the first one created
