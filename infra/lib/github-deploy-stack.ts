import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

interface Props extends cdk.StackProps {
  /** owner/name of the one repository allowed to deploy. */
  githubRepo: string;
  /**
   * How GitHub names the repository in the token's subject. Repositories with
   * immutable subjects include the owner and repository ids
   * (`repo:owner@123/name@456`), so a renamed or recreated repo does not match.
   * See `gh api repos/OWNER/NAME/actions/oidc/customization/sub`.
   */
  githubSubjectPrefix?: string;
  /** The Route 53 zone the site's records live in. */
  hostedZoneId: string;
}

/**
 * The role GitHub Actions uses to deploy. GitHub proves which repository and
 * branch a workflow is running for with a short-lived OIDC token, and AWS
 * swaps that for temporary credentials: there is no access key to leak.
 *
 * The role can do exactly one thing: assume the roles `cdk bootstrap` made in
 * this account and region. Those are what actually deploy stacks and upload
 * assets, which is the standard CDK arrangement for CI.
 */
export class GithubDeployStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);

    const provider = new iam.OpenIdConnectProvider(this, 'GithubOidc', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });

    const role = new iam.Role(this, 'DeployRole', {
      roleName: 'mathews-one-github-deploy',
      description: `Lets GitHub Actions in ${props.githubRepo} (main branch only) run cdk deploy`,
      maxSessionDuration: cdk.Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          // Only workflows running on main of this repository. Pull requests
          // and forks get a different subject and are refused.
          'token.actions.githubusercontent.com:sub': `${props.githubSubjectPrefix ?? `repo:${props.githubRepo}`}:ref:refs/heads/main`,
        },
      }),
    });

    const qualifier = cdk.DefaultStackSynthesizer.DEFAULT_QUALIFIER;
    role.addToPolicy(
      new iam.PolicyStatement({
        sid: 'AssumeCdkBootstrapRoles',
        actions: ['sts:AssumeRole'],
        resources: ['deploy', 'file-publishing', 'image-publishing', 'lookup'].map(
          (kind) => `arn:aws:iam::${this.account}:role/cdk-${qualifier}-${kind}-role-${this.account}-${this.region}`,
        ),
      }),
    );

    // What CloudFormation itself may do when it deploys the site stack. `cdk
    // bootstrap` is pointed at this policy instead of its default,
    // AdministratorAccess, so a push to main can change the site and nothing else.
    const site = 'MathewsOneSite';
    const execution = new iam.ManagedPolicy(this, 'CdkExecutionPolicy', {
      managedPolicyName: 'mathews-one-cdk-execution',
      description: 'What CloudFormation may do when deploying the mathews.one site stack',
      statements: [
        new iam.PolicyStatement({ sid: 'SiteBucket', actions: ['s3:*'], resources: [`arn:aws:s3:::${site.toLowerCase()}-*`] }),
        new iam.PolicyStatement({
          sid: 'ReadCdkAssets',
          actions: ['s3:GetObject', 's3:GetBucketLocation', 's3:ListBucket'],
          resources: [`arn:aws:s3:::cdk-${qualifier}-assets-${this.account}-${this.region}`, `arn:aws:s3:::cdk-${qualifier}-assets-${this.account}-${this.region}/*`],
        }),
        new iam.PolicyStatement({ sid: 'Cdn', actions: ['cloudfront:*', 'acm:*'], resources: ['*'] }),
        new iam.PolicyStatement({
          sid: 'Dns',
          actions: ['route53:GetHostedZone', 'route53:ChangeResourceRecordSets', 'route53:ListResourceRecordSets'],
          resources: [`arn:aws:route53:::hostedzone/${props.hostedZoneId}`],
        }),
        new iam.PolicyStatement({ sid: 'DnsChanges', actions: ['route53:GetChange', 'route53:ListHostedZones'], resources: ['*'] }),
        new iam.PolicyStatement({
          sid: 'DeployHelpers',
          actions: ['lambda:*'],
          resources: [`arn:aws:lambda:${this.region}:${this.account}:function:${site}-*`, `arn:aws:lambda:${this.region}:${this.account}:layer:*`],
        }),
        new iam.PolicyStatement({
          sid: 'HelperRoles',
          actions: [
            'iam:CreateRole', 'iam:DeleteRole', 'iam:GetRole', 'iam:PassRole', 'iam:TagRole', 'iam:UntagRole', 'iam:UpdateAssumeRolePolicy',
            'iam:AttachRolePolicy', 'iam:DetachRolePolicy', 'iam:PutRolePolicy', 'iam:DeleteRolePolicy', 'iam:GetRolePolicy',
          ],
          resources: [`arn:aws:iam::${this.account}:role/${site}-*`],
        }),
        new iam.PolicyStatement({ sid: 'Logs', actions: ['logs:*'], resources: [`arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/${site}-*`, `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/${site}-*:*`] }),
        new iam.PolicyStatement({ sid: 'BootstrapVersion', actions: ['ssm:GetParameter', 'ssm:GetParameters'], resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/cdk-bootstrap/*`] }),
      ],
    });

    new cdk.CfnOutput(this, 'DeployRoleArn', { value: role.roleArn });
    new cdk.CfnOutput(this, 'CdkExecutionPolicyArn', { value: execution.managedPolicyArn });
  }
}
