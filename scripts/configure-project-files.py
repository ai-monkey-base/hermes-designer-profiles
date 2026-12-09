#!/usr/bin/env python3
"""Give existing Hermes profiles read-only MCP access to one local project."""

import argparse
import os
from copy import deepcopy
from pathlib import Path
from shutil import copyfile
from tempfile import mkdtemp

LOCAL_PLATFORMS = {"cli", "acp", "desktop"}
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", type=Path, required=True)
    parser.add_argument("--server", type=Path, required=True, help="Installed mcp-server-filesystem executable")
    parser.add_argument("--apply", action="store_true", help="Write the validated configuration after making backups")
    parser.add_argument("project", type=Path, help="Approved local project directory")
    args = parser.parse_args()
    home, project = (path.expanduser().resolve(strict=True) for path in (args.home, args.project))
    executable = args.server.expanduser().absolute()
    if not project.is_dir() or not executable.is_file() or not (home / "config.yaml").is_file():
        parser.error("Expected an existing Hermes home, project directory and MCP executable")
    os.environ["HERMES_HOME"] = str(home)

    from hermes_cli.config import atomic_config_replace, require_readable_config_before_write

    paths = {"default": home / "config.yaml"}
    paths.update({file.parent.name: file for file in sorted(home.glob("profiles/*/config.yaml"))})
    changes = []
    for role, path in paths.items():
        source = path.read_bytes()
        current = require_readable_config_before_write(path)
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
    backup = Path(mkdtemp(prefix="project-files-", dir=backup_root))
    for path, _, _ in changes:
        destination = backup / path.relative_to(home)
        destination.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        copyfile(path, destination)
        destination.chmod(0o600)
    print(f"Backups: {backup}")
    for path, _, updated in changes:
        atomic_config_replace(path, updated)
    print(f"Applied read-only access for {project} to {len(changes)} profiles")


if __name__ == "__main__":
    main()
