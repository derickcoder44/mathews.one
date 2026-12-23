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
  /** Where the site is served, e.g. derick.mathews.one. */
  domainName: string;
  /** The Route 53 zone that name lives in, e.g. mathews.one. */
  zoneName: string;
  hostedZoneId: string;
  /** Must come from us-east-1: CloudFront accepts certificates from nowhere else. */
  certificate: acm.ICertificate;
}

/**
 * The site: a private S3 bucket behind CloudFront, and the DNS records for
 * its domain name. The built site (../sites/derick/dist) is uploaded as part
 * of the same deployment, so `cdk deploy` is the whole release.
 */
export class SiteStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);
    const { domainName } = props;
    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: props.hostedZoneId,
      zoneName: props.zoneName,
    });

    // Nothing reads the bucket directly: it is private and only CloudFront can fetch from it.
    const bucket = new s3.Bucket(this, 'Bucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true, // the contents are a build output, safe to throw away
    });

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: domainName,
      domainNames: [domainName],
      certificate: props.certificate,
      defaultRootObject: 'index.html',
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100, // North America and Europe: the cheapest tier
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        compress: true,
      },
      // A private bucket answers 403 for a missing object.
      errorResponses: [403, 404].map((httpStatus) => ({ httpStatus, responseHttpStatus: 404, responsePagePath: '/404.html', ttl: cdk.Duration.minutes(5) })),
    });

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    new route53.ARecord(this, 'A', { zone, recordName: domainName, target });
    new route53.AaaaRecord(this, 'Aaaa', { zone, recordName: domainName, target });

    const dist = path.join(SITES_DIR, OWN_SITE, 'dist');
    // Vite fingerprints everything under assets/, so those can be cached for good.
    new s3deploy.BucketDeployment(this, 'DeployAssets', {
      destinationBucket: bucket,
      sources: [s3deploy.Source.asset(path.join(dist, 'assets'))],
      destinationKeyPrefix: 'assets',
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=31536000, immutable')],
      prune: false,
    });
    // Everything else (the page, models, the résumé) keeps its name between releases, so it is revalidated.
    new s3deploy.BucketDeployment(this, 'DeployPages', {
      destinationBucket: bucket,
      sources: [s3deploy.Source.asset(dist, { exclude: ['assets', 'assets/**'] })],
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=0, must-revalidate')],
      prune: false,
      distribution,
      distributionPaths: ['/*'],
    });

    new cdk.CfnOutput(this, 'Url', { value: `https://${domainName}` });
    new cdk.CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
  }
}
