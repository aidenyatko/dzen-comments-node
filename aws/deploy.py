import argparse
import ipaddress
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()


def main():
    parser = argparse.ArgumentParser(
        description="Provision a new host or upload a committed release"
    )
    parser.add_argument("action", choices=["plan", "create", "release"])
    parser.add_argument("--stack", required=True)
    parser.add_argument("--region", required=True)
    parser.add_argument("--vpc")
    parser.add_argument("--subnet")
    parser.add_argument("--key-name")
    parser.add_argument("--admin-ip", type=ipaddress.IPv4Address)
    parser.add_argument("--domain")
    parser.add_argument("--identity", type=Path)
    args = parser.parse_args()
    if not re.fullmatch("[a-zA-Z][a-zA-Z0-9-]{0,80}", args.stack):
        parser.error("Invalid stack name")
    aws = ["aws", "cloudformation", "--region", args.region, "--no-cli-pager"]
    if args.action in ("create", "plan"):
        if not all((args.vpc, args.subnet, args.key_name, args.admin_ip)):
            parser.error("Supply --vpc --subnet --key-name and --admin-ip")
        parameters = dict(
            Vpc=args.vpc,
            Subnet=args.subnet,
            KeyName=args.key_name,
            AdminCidr=f"{args.admin_ip}/32",
        )
        command = aws + [
            "create-stack",
            "--stack-name",
            args.stack,
            "--template-body",
            "file://aws/stack.yaml",
            "--parameters",
            json.dumps(
                [dict(ParameterKey=k, ParameterValue=v) for k, v in parameters.items()]
            ),
        ]
        if args.action == "plan":
            print(json.dumps(command, indent=2))
            return
        print(run(*command))
        run(*aws, "wait", "stack-create-complete", "--stack-name", args.stack)
    address = str(
        ipaddress.IPv4Address(
            run(
                *aws,
                "describe-stacks",
                "--stack-name",
                args.stack,
                "--query",
                "Stacks[0].Outputs[?OutputKey=='PublicIPv4'].OutputValue | [0]",
                "--output",
                "text",
            )
        )
    )
    if args.action == "create":
        print(
            "Point the DNS A record to",
            address,
            "and verify the SSH host key before release.",
        )
        return
    if not args.identity or not args.identity.is_file():
        parser.error("Supply --identity with a path to your SSH private key")
    if not args.domain or not re.fullmatch(
        r"(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}", args.domain
    ):
        parser.error("Supply a lowercase DNS name")
    if run("git", "status", "--porcelain"):
        parser.error("Commit or stash local changes before releasing")
    revision = run("git", "rev-parse", "HEAD")
    bundle = subprocess.check_output(
        ["git", "archive", "--format=tar", revision], cwd=ROOT
    )
    directory = f"/opt/margin/releases/{revision}"
    commands = [
        "cloud-init status --wait >/dev/null",
        f"sudo mkdir -p {directory}",
        f"sudo tar xf - -C {directory}",
        f"cd {directory}",
        f"sudo bash aws/start.sh {args.domain}",
    ]
    subprocess.run(
        [
            "ssh",
            "-o",
            "StrictHostKeyChecking=yes",
            "-i",
            str(args.identity),
            "ubuntu@" + address,
            " && ".join(commands),
        ],
        input=bundle,
        check=True,
    )
    print("Released", revision, "to https://" + args.domain)


if __name__ == "__main__":
    main()
