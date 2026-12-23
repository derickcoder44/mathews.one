import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

/** Every role in the site's stacks must carry this permissions boundary. */
export const BOUNDARY_NAME = 'mathews-one-helper-boundary';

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
  /** The main site's address. */
  domainName: string;
  /** The zone; guest sites are served at `*.<zoneName>`. */
  zoneName: string;
  /** The Route 53 zone the site's records live in. */
  hostedZoneId: string;
  /** Regions the pipeline deploys to; each needs `cdk bootstrap`. */
  deployRegions: string[];
  /** Stack names whose resources CloudFormation may manage. */
  stackPrefixes: string[];
}

/**
 * The role GitHub Actions uses to deploy. GitHub proves which repository and
 * branch a workflow is running for with a short-lived OIDC token, and AWS
 * swaps that for temporary credentials: there is no access key to leak.
 *
 * The role can do exactly one thing: assume the roles `cdk bootstrap` made in
 * this account, in the regions the site uses. Those are what actually deploy stacks and upload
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
    const zone = `arn:aws:route53:::hostedzone/${props.hostedZoneId}`;
    role.addToPolicy(
      new iam.PolicyStatement({
        sid: 'AssumeCdkBootstrapRoles',
        actions: ['sts:AssumeRole'],
        resources: props.deployRegions.flatMap((region) =>
          // Not the lookup role (account-wide read access) or the image one: the site needs neither.
          ['deploy', 'file-publishing'].map(
            (kind) => `arn:aws:iam::${this.account}:role/cdk-${qualifier}-${kind}-role-${this.account}-${region}`,
          ),
        ),
      }),
    );

    // What CloudFormation itself may do when it deploys the site's stacks. `cdk
    // bootstrap` is pointed at this policy instead of its default,
    // AdministratorAccess, so a push to main can change the site and nothing else.
    const each = (arn: (prefix: string) => string[]) => props.stackPrefixes.flatMap(arn);
    const siteBuckets = each((p) => [`arn:aws:s3:::${p.toLowerCase()}-*`]);
    const assetBuckets = props.deployRegions.flatMap((region) => {
      const assets = `arn:aws:s3:::cdk-${qualifier}-assets-${this.account}-${region}`;
      return [assets, `${assets}/*`];
    });
    const exports = `arn:aws:ssm:*:${this.account}:parameter/cdk/exports/*`;

    // The stacks contain a few helper Lambdas (copying files into the bucket,
    // passing the certificate's ARN between regions), each with a role. Every
    // such role must carry this boundary, which caps it at what those helpers
    // need. Without it, a change pushed to main could define a role with any
    // permissions it liked and have CloudFormation create it.
    const boundary = new iam.ManagedPolicy(this, 'HelperBoundary', {
      managedPolicyName: BOUNDARY_NAME,
      description: 'The most any helper role in the mathews.one site stacks may do',
      statements: [
        new iam.PolicyStatement({ sid: 'Logs', actions: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'], resources: ['*'] }),
        new iam.PolicyStatement({ sid: 'SiteFiles', actions: ['s3:GetBucket*', 's3:GetObject*', 's3:List*', 's3:PutObject*', 's3:DeleteObject*', 's3:Abort*'], resources: siteBuckets }),
        new iam.PolicyStatement({ sid: 'ReadCdkAssets', actions: ['s3:GetBucket*', 's3:GetObject*', 's3:List*'], resources: assetBuckets }),
        new iam.PolicyStatement({ sid: 'RefreshCdn', actions: ['cloudfront:CreateInvalidation', 'cloudfront:GetInvalidation'], resources: ['*'] }),
        new iam.PolicyStatement({
          sid: 'CrossRegionExports',
          actions: ['ssm:GetParameters', 'ssm:PutParameter', 'ssm:DeleteParameters', 'ssm:ListTagsForResource', 'ssm:AddTagsToResource', 'ssm:RemoveTagsFromResource'],
          resources: [exports],
        }),
      ],
    });
    const helperRoles = each((p) => [`arn:aws:iam::${this.account}:role/${p}-*`]);
    const bounded = { StringEquals: { 'iam:PermissionsBoundary': boundary.managedPolicyArn } };
    const execution = new iam.ManagedPolicy(this, 'CdkExecutionPolicy', {
      managedPolicyName: 'mathews-one-cdk-execution',
      description: 'What CloudFormation may do when deploying the mathews.one site stack',
      statements: [
        new iam.PolicyStatement({ sid: 'SiteBucket', actions: ['s3:*'], resources: siteBuckets }),
        new iam.PolicyStatement({
          sid: 'ReadCdkAssets',
          actions: ['s3:GetObject', 's3:GetBucketLocation', 's3:ListBucket'],
          resources: assetBuckets,
        }),
        new iam.PolicyStatement({ sid: 'Cdn', actions: ['cloudfront:*', 'acm:*'], resources: ['*'] }),
        new iam.PolicyStatement({ sid: 'Dns', actions: ['route53:GetHostedZone', 'route53:ListResourceRecordSets'], resources: [zone] }),
        // Only the main site's name, the guest sites' wildcard and the two certificates'
        // validation records, never any other name in the zone.
        new iam.PolicyStatement({
          sid: 'DnsRecords',
          actions: ['route53:ChangeResourceRecordSets'],
          resources: [zone],
          conditions: {
            'ForAllValues:StringLike': {
              'route53:ChangeResourceRecordSetsNormalizedRecordNames': [
                props.domainName,
                `_*.${props.domainName}`, // its certificate's validation record
                `\\052.${props.zoneName}`, // the guest sites' wildcard, *.zone, as Route 53 writes it
                `_${'?'.repeat(32)}.${props.zoneName}`, // the wildcard certificate's validation record
                props.zoneName, // the bare domain and www, which redirect to the main site
                `www.${props.zoneName}`,
                `_${'?'.repeat(32)}.www.${props.zoneName}`,
              ],
            },
            'ForAllValues:StringEquals': { 'route53:ChangeResourceRecordSetsRecordTypes': ['A', 'AAAA', 'CNAME'] },
          },
        }),
        new iam.PolicyStatement({ sid: 'DnsChanges', actions: ['route53:GetChange', 'route53:ListHostedZones'], resources: ['*'] }),
        new iam.PolicyStatement({
          sid: 'DeployHelpers',
          actions: ['lambda:*'],
          resources: [...each((p) => [`arn:aws:lambda:*:${this.account}:function:${p}-*`]), `arn:aws:lambda:*:${this.account}:layer:*`],
        }),
        new iam.PolicyStatement({
          sid: 'HelperRoles',
          actions: ['iam:DeleteRole', 'iam:GetRole', 'iam:GetRolePolicy', 'iam:TagRole', 'iam:UntagRole', 'iam:UpdateAssumeRolePolicy'],
          resources: helperRoles,
        }),
        // Creating a role, or changing what one may do, only with the boundary attached.
        new iam.PolicyStatement({
          sid: 'BoundedHelperRoles',
          actions: ['iam:CreateRole', 'iam:PutRolePermissionsBoundary', 'iam:PutRolePolicy', 'iam:DeleteRolePolicy', 'iam:DetachRolePolicy'],
          resources: helperRoles,
          conditions: bounded,
        }),
        new iam.PolicyStatement({
          sid: 'BoundedHelperLogging',
          actions: ['iam:AttachRolePolicy'],
          resources: helperRoles,
          conditions: { ...bounded, ArnEquals: { 'iam:PolicyARN': 'arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole' } },
        }),
        new iam.PolicyStatement({
          sid: 'HelperRolesToLambda',
          actions: ['iam:PassRole'],
          resources: helperRoles,
          conditions: { StringEquals: { 'iam:PassedToService': 'lambda.amazonaws.com' } },
        }),
        new iam.PolicyStatement({
          sid: 'Logs',
          actions: ['logs:*'],
          resources: each((p) => [`arn:aws:logs:*:${this.account}:log-group:/aws/lambda/${p}-*`, `arn:aws:logs:*:${this.account}:log-group:/aws/lambda/${p}-*:*`]),
        }),
        new iam.PolicyStatement({ sid: 'BootstrapVersion', actions: ['ssm:GetParameter', 'ssm:GetParameters'], resources: [`arn:aws:ssm:*:${this.account}:parameter/cdk-bootstrap/*`] }),
        // The site stack reads the certificate's ARN, exported from us-east-1, through SSM.
        new iam.PolicyStatement({
          sid: 'CrossRegionExports',
          actions: ['ssm:GetParameter', 'ssm:GetParameters'],
          resources: each((p) => [`arn:aws:ssm:*:${this.account}:parameter/cdk/exports/${p}/*`, `arn:aws:ssm:*:${this.account}:parameter/cdk/exports/${p}-*/*`]),
        }),
      ],
    });

    new cdk.CfnOutput(this, 'DeployRoleArn', { value: role.roleArn });
    new cdk.CfnOutput(this, 'CdkExecutionPolicyArn', { value: execution.managedPolicyArn });
    new cdk.CfnOutput(this, 'HelperBoundaryArn', { value: boundary.managedPolicyArn });
  }
}
