import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import type * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';
import { OWN_SITE, SITES_DIR } from './sites';

interface Props extends cdk.StackProps {
  /** The zone the guest sites live directly under, e.g. mathews.one. */
  zoneName: string;
  hostedZoneId: string;
  /** A certificate for `*.<zoneName>`, from us-east-1. */
  certificate: acm.ICertificate;
}

/**
 * Every guest site at once. The folders in sites/ are copied into one private
 * bucket, and one CloudFront distribution answers for `*.mathews.one`, serving
 * each request from the folder named by the first part of the address:
 * yourname.mathews.one/photos/ is sites/yourname/photos/index.html.
 *
 * So adding a site is adding a folder. Nothing here changes, and no new AWS
 * resources or permissions are needed. Names with their own DNS records
 * (derick, and anything else set up separately) are unaffected: a specific
 * record always wins over the wildcard.
 */
export class GuestSitesStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);
    const wildcard = `*.${props.zoneName}`;
    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: props.hostedZoneId,
      zoneName: props.zoneName,
    });

    const bucket = new s3.Bucket(this, 'Bucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true, // everything in it comes from the repository
    });

    // Runs on every request, before the cache: picks the folder from the address
    // and turns a bare directory into its index.html.
    const route = new cloudfront.Function(this, 'Route', {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      comment: 'Serve each guest site from its own folder',
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  var host = request.headers.host ? request.headers.host.value.toLowerCase() : '';
  var name = host.split('.')[0];
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) name = '_';
  var uri = request.uri;
  if (uri.endsWith('/')) uri += 'index.html';
  else if (uri.split('/').pop().indexOf('.') < 0) uri += '/index.html';
  request.uri = '/' + name + uri;
  return request;
}`),
    });

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: wildcard,
      domainNames: [wildcard],
      certificate: props.certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        compress: true,
        functionAssociations: [{ function: route, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
      // A private bucket answers 403 for a missing object, which is also what an
      // address nobody has claimed gets.
      errorResponses: [403, 404].map((httpStatus) => ({ httpStatus, responseHttpStatus: 404, responsePagePath: '/404.html', ttl: cdk.Duration.minutes(5) })),
    });

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    new route53.ARecord(this, 'A', { zone, recordName: wildcard, target });
    new route53.AaaaRecord(this, 'Aaaa', { zone, recordName: wildcard, target });

    new s3deploy.BucketDeployment(this, 'Deploy', {
      destinationBucket: bucket,
      sources: [
        // Folders starting with _ (the template) and loose files are not sites.
        s3deploy.Source.asset(SITES_DIR, { exclude: ['_*', '_*/**', '.*', 'README.md', OWN_SITE, `${OWN_SITE}/**`] }),
        s3deploy.Source.asset(path.join(__dirname, '..', 'guest-assets')), // the shared "nothing here" page
      ],
      // Hand-written files with ordinary names: revalidated often, and a file
      // deleted from a folder is deleted from the site.
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=300, must-revalidate')],
      prune: true,
      distribution,
      distributionPaths: ['/*'],
    });

    new cdk.CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
  }
}
