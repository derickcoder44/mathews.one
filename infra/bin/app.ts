#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { GithubDeployStack } from '../lib/github-deploy-stack';
import { SiteStack } from '../lib/site-stack';

const app = new cdk.App();

// Everything lives in us-east-1: CloudFront only accepts certificates from
// there, and keeping one region means one CDK bootstrap.
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' };
const domainName: string = app.node.tryGetContext('domainName');
const zoneName: string = app.node.tryGetContext('zoneName');
const githubRepo: string = app.node.tryGetContext('githubRepo');

// Deployed once by hand, by someone with admin rights. It creates the role
// GitHub Actions assumes; no AWS keys are ever stored in GitHub.
const hostedZoneId: string | undefined = process.env.HOSTED_ZONE_ID ?? app.node.tryGetContext('hostedZoneId');
if (!hostedZoneId) throw new Error(`Set HOSTED_ZONE_ID (or -c hostedZoneId=...) to the Route 53 zone for ${domainName}`);

new GithubDeployStack(app, 'MathewsOneGithubDeploy', {
  env,
  githubRepo,
  githubSubjectPrefix: app.node.tryGetContext('githubSubjectPrefix'),
  hostedZoneId,
});

// Deployed by the pipeline on every push to main.
new SiteStack(app, 'MathewsOneSite', {
  env,
  domainName,
  zoneName,
  hostedZoneId, // not a secret, but kept out of the repo: the pipeline passes it in
});
