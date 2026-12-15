# AWS release guide

This is a single-host option for a demo. No deployment runs on push. Plan is offline. Create provisions billable resources. Release connects to an existing host and may interrupt service. Use a different stack and DNS name per repository.

## Requirements

Use Python 3.10+, Git, OpenSSH, AWS CLI v2 and an authenticated AWS profile with permission to manage the template resources. Select a public subnet with an internet gateway in the supplied VPC, an existing EC2 key pair in the same region and a DNS name under your control. The regional Canonical SSM parameter in stack.yaml selects Ubuntu 24.04 on x86-64. Check region availability, quotas and costs before provisioning.

## Offline preview

From the repository root, inspect the generated argument list. The example identifiers and documentation address are placeholders.

    python aws/deploy.py plan --stack margin-node --region eu-central-1 --vpc vpc-example --subnet subnet-example --key-name operator --admin-ip 192.0.2.1

This local preview does not query AWS or estimate costs. For static checks use cfn-lint aws/stack.yaml and bash -n aws/start.sh.

## Provision and release only when approved

1. Replace the example inputs and change plan to create. The script creates a new stack, waits and prints the Elastic IP. The template creates one t3.large, an encrypted 40 GiB gp3 root disk, a security group and an Elastic IP. Ports 80 and 443 accept HTTP(S). SSH is limited to the supplied IPv4 address. No GitHub credentials are copied to the server.
2. Set the DNS A record to the output IP. Remove conflicting AAAA records. Wait for DNS propagation. Compare the SSH host fingerprint with trusted EC2 console output before saving it in known_hosts. Check that cloud-init completed successfully.
3. Run the following from a clean checkout of the desired commit. Supply the actual key path and hostname.

    python aws/deploy.py release --stack margin-node --region eu-central-1 --domain comments.example.org --identity ~/.ssh/operator.pem

The release streams git archive HEAD over SSH. Compose builds on the host. Caddy terminates TLS, forwards WebSocket upgrades and stores certificates in a Docker volume. Random database, search and broker passwords persist in /opt/margin/broker.env. Coordinate rotation with the matching service. The gateway trusts one proxy hop only in this configuration. Wait for certificate issuance, then check https://comments.example.org/health and post a test reply in a second tab.

## Maintenance

Use a clean checkout of the previous compatible revision and repeat release to roll back application code. Verify schema compatibility before downgrading. Back up the broker environment file and all volumes together during a maintenance window with the stack stopped, and restore-test snapshots. This configuration has one failure domain. Configure backups, alerting, access logs, patching and traffic limits before exposing it to untrusted traffic.

The instance root disk and local data are deleted on termination. After backups and explicit approval, delete the stack in CloudFormation and remove the DNS record. Verify that all chargeable resources have been released.
