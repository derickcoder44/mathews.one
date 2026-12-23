import * as cdk from 'aws-cdk-lib';
import type * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import { Construct } from 'constructs';

interface Props extends cdk.StackProps {
  /** The names to redirect, e.g. mathews.one and www.mathews.one. */
  fromNames: string[];
  /** Where they go, e.g. derick.mathews.one. */
  toName: string;
  zoneName: string;
  hostedZoneId: string;
  /** A certificate for every name in fromNames, from us-east-1. */
  certificate: acm.ICertificate;
}

/**
 * Sends the bare domain (and www) to the main site, keeping the path, so that
 * someone who types mathews.one lands somewhere. A distribution that never
 * reaches its origin: a function answers every request with a redirect.
 */
export class RedirectStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);
    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: props.hostedZoneId,
      zoneName: props.zoneName,
    });

    const redirect = new cloudfront.Function(this, 'Redirect', {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      comment: `Redirect to ${props.toName}`,
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  var query = [];
  for (var key in request.querystring) {
    var q = request.querystring[key];
    var values = q.multiValue ? q.multiValue : [q];
    for (var i = 0; i < values.length; i++) query.push(values[i].value === '' ? key : key + '=' + values[i].value);
  }
  return {
    statusCode: 301,
    statusDescription: 'Moved Permanently',
    headers: {
      location: { value: 'https://${props.toName}' + request.uri + (query.length ? '?' + query.join('&') : '') },
      'cache-control': { value: 'public, max-age=3600' },
    },
  };
}`),
    });

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: `${props.fromNames.join(', ')} -> ${props.toName}`,
      domainNames: props.fromNames,
      certificate: props.certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        origin: new origins.HttpOrigin(props.toName), // never reached
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        functionAssociations: [{ function: redirect, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
    });

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    props.fromNames.forEach((recordName, i) => {
      new route53.ARecord(this, `A${i}`, { zone, recordName, target });
      new route53.AaaaRecord(this, `Aaaa${i}`, { zone, recordName, target });
    });
  }
}
