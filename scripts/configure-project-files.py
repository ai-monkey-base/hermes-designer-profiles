#!/usr/bin/env python3
"""Configure local project access or native local tools for existing Hermes profiles."""

import argparse
import os
from copy import deepcopy
from pathlib import Path
from shutil import copyfile
from tempfile import mkdtemp

LOCAL_PLATFORMS = {"cli", "acp", "desktop"}
LOCAL_TOOLS = {"terminal", "file", "browser", "code_execution", "computer_use", "vision", "video"}
READ_TOOLS = ["read_text_file", "read_multiple_files", "read_media_file", "list_directory", "search_files"]
READ_ONLY_FLAGS = ["--read-only", "--confine-roots"]


def plan_profile(config, role, project, executable):
    from tools.toolsets import PLATFORMS, _get_platform_tools, _platform_default_toolset

    updated = deepcopy(config)
    servers = updated.setdefault("mcp_servers", {})
    name = "review-files" if role == "design-critic" and "review-files" in servers else "project-files"
    server = servers.setdefault(name, {
        "enabled": True,
        "command": str(executable),
        "args": READ_ONLY_FLAGS.copy(),
        "trust": "untrusted",
        "tools": {"include": READ_TOOLS, "resources": False, "prompts": False},
    })
    if server.get("command") != str(executable) or not set(READ_ONLY_FLAGS) <= set(server.get("args", [])):
        raise ValueError(f"{role}: incompatible existing {name} server")
    if not server.get("enabled", True) or not set(server.get("tools", {}).get("include", [])) <= set(READ_TOOLS):
        raise ValueError(f"{role}: {name} must be enabled and restricted to read tools")
    if "read_text_file" not in server["tools"]["include"]:
        raise ValueError(f"{role}: {name} must expose read_text_file")
    if str(project) not in server["args"]:
        server["args"].append(str(project))

    selections = updated.setdefault("platform_toolsets", {})
    server_selectors = set(servers) | {f"mcp-{alias}" for alias in servers} | {"no_mcp"}
    for platform in sorted(set(PLATFORMS) | LOCAL_PLATFORMS | selections.keys()):
        before = _get_platform_tools(config, platform)
        expected = before | {name} if platform in LOCAL_PLATFORMS else before - {name}
        if _get_platform_tools(updated, platform) == expected:
            continue

        configured = selections.get(platform, [_platform_default_toolset(platform)])
        if not isinstance(configured, list):
            raise ValueError(f"{role}: unsupported toolset selection for {platform}")
        native = [toolset for toolset in configured if toolset not in server_selectors]
        aliases = [f"mcp-{alias}" for alias in sorted(expected & servers.keys())]
        selections[platform] = [*native, *(aliases or ["no_mcp"])]
        if _get_platform_tools(updated, platform) != expected:
            selections[platform] = [*sorted(before - servers.keys()), *(aliases or ["no_mcp"])]
        if _get_platform_tools(updated, platform) != expected:
            raise ValueError(f"{role}: cannot preserve existing tools for {platform}")

    return updated, name


def plan_full_local_tools(config, role):
    from agent.skill_utils import parse_config_string_list
    from tools.toolsets import PLATFORMS, _get_platform_tools

    updated = deepcopy(config)
    agent = updated.get("agent") or {}
    disabled = parse_config_string_list(agent.get("disabled_toolsets") or [])
    if LOCAL_TOOLS.intersection(disabled):
        agent["disabled_toolsets"] = [name for name in disabled if name not in LOCAL_TOOLS]
    selections = updated.setdefault("platform_toolsets", {})
    servers = (config.get("mcp_servers") or {}).keys()
    for platform in sorted(set(PLATFORMS) | LOCAL_PLATFORMS | selections.keys()):
        before = _get_platform_tools(config, platform)
        expected = before | LOCAL_TOOLS if platform in LOCAL_PLATFORMS else before
        if _get_platform_tools(updated, platform) == expected:
            continue

        native = sorted(expected - servers)
        mcp = [f"mcp-{name}" for name in sorted(expected & servers)]
        selections[platform] = [*native, *(mcp or ["no_mcp"])]
        if _get_platform_tools(updated, platform) != expected:
            raise ValueError(f"{role}: cannot enable local tools while preserving {platform} selection")

    return updated, "full local tools"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", type=Path, required=True)
    parser.add_argument("--server", type=Path, help="Installed mcp-server-filesystem executable")
    parser.add_argument("--full-local-tools", action="store_true", help="Enable native local tools on CLI, ACP and Desktop")
    parser.add_argument("--apply", action="store_true", help="Write the validated configuration after making backups")
    parser.add_argument("project", type=Path, nargs="?", help="Approved local project directory for read-only access")
    args = parser.parse_args()
    home = args.home.expanduser().resolve(strict=True)
    if not (home / "config.yaml").is_file():
        parser.error("Expected an existing Hermes home")
    if args.full_local_tools:
        if args.project or args.server:
            parser.error("--full-local-tools does not take a project directory or MCP executable")
    else:
        if not args.project or not args.server:
            parser.error("Read-only access requires a project directory and --server")
        project = args.project.expanduser().resolve(strict=True)
        executable = args.server.expanduser().absolute()
        if not project.is_dir() or not executable.is_file():
            parser.error("Expected an existing project directory and MCP executable")
    os.environ["HERMES_HOME"] = str(home)

    from hermes_cli.config import atomic_config_replace, require_readable_config_before_write

    paths = {"default": home / "config.yaml"}
    paths.update({file.parent.name: file for file in sorted(home.glob("profiles/*/config.yaml"))})
    changes = []
    for role, path in paths.items():
        source = path.read_bytes()
        current = require_readable_config_before_write(path)
        if args.full_local_tools:
            updated, name = plan_full_local_tools(current, role)
        else:
            updated, name = plan_profile(current, role, project, executable)
        print(f"{role}: {name} {'set up' if updated == current else 'update required'}")
        if updated != current:
            changes.append((path, source, updated))

    if not args.apply or not changes:
        return
    if any(path.read_bytes() != source for path, source, _ in changes):
        raise RuntimeError("A profile changed while planning; rerun the configuration")
    backup_root = home / "backups"
    backup_root.mkdir(mode=0o700, exist_ok=True)
    prefix = "full-local-tools-" if args.full_local_tools else "project-files-"
    backup = Path(mkdtemp(prefix=prefix, dir=backup_root))
    for path, _, _ in changes:
        destination = backup / path.relative_to(home)
        destination.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        copyfile(path, destination)
        destination.chmod(0o600)
    print(f"Backups: {backup}")
    for path, _, updated in changes:
        atomic_config_replace(path, updated)
    policy = "full local tools" if args.full_local_tools else f"read-only access for {project}"
    print(f"Applied {policy} to {len(changes)} profiles")


if __name__ == "__main__":
    main()
