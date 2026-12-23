import * as cdk from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { Construct } from 'constructs';

interface Props extends cdk.StackProps {
  domainName: string;
  /** Further names the same certificate should cover. */
  alsoFor?: string[];
  zoneName: string;
  hostedZoneId: string;
}

/**
 * The site's TLS certificate. It is a stack of its own because CloudFront only
 * takes certificates from us-east-1, while everything else lives in us-west-2.
 */
export class CertificateStack extends cdk.Stack {
  readonly certificate: acm.ICertificate;

  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);
    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: props.hostedZoneId,
      zoneName: props.zoneName,
    });
    this.certificate = new acm.Certificate(this, 'Certificate', {
      domainName: props.domainName,
      subjectAlternativeNames: props.alsoFor,
      validation: acm.CertificateValidation.fromDns(zone),
    });
  }
}
