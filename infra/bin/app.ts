#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { CertificateStack } from '../lib/certificate-stack';
import { GithubDeployStack } from '../lib/github-deploy-stack';
import { SiteStack } from '../lib/site-stack';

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
  githubSubjectPrefix: app.node.tryGetContext('githubSubjectPrefix'),
  hostedZoneId,
  deployRegions: [virginia.region, oregon.region],
  stackPrefixes: ['MathewsOneSite', 'MathewsOneCert'],
});

// Deployed by the pipeline on every push to main.
const { certificate } = new CertificateStack(app, 'MathewsOneCert', {
  env: virginia,
  crossRegionReferences: true,
  domainName,
  zoneName,
  hostedZoneId,
});
new SiteStack(app, 'MathewsOneSite', {
  env: oregon,
  crossRegionReferences: true,
  domainName,
  zoneName,
  hostedZoneId, // not a secret, but kept out of the repo: the pipeline passes it in
  certificate,
});
