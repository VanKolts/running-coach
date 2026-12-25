#!/usr/bin/env python3
"""Writes RunCoach.xcodeproj/project.pbxproj from the short description below.

Run it after adding a target or changing a build setting:  python3 make_project.py
Source files need no listing: each target compiles whole folders (Xcode's
"synchronized folders"), so new .swift files are picked up automatically.
"""
import hashlib
import os

HERE = os.path.dirname(os.path.abspath(__file__))
APP_ID = 'io.github.vankolts.runcoach'

COPY_WEB = r'''set -euo pipefail
# Copies the web app into the iPhone app. Allow-list only: index.html, the manifest,
# css/, js/ and icons/. Nothing else from the repo (never private/ or scripts/).
SRC="${SRCROOT}/../.."
DST="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}/web"
rm -rf "${DST}"
mkdir -p "${DST}"
for item in index.html manifest.webmanifest css js icons; do
  cp -R "${SRC}/${item}" "${DST}/"
done
if [ -e "${DST}/private" ] || [ -e "${DST}/sw.js" ]; then echo "error: unexpected file in web bundle"; exit 1; fi
'''

COMMON = {
    'CODE_SIGN_STYLE': 'Automatic',
    'CURRENT_PROJECT_VERSION': '1',
    'MARKETING_VERSION': '1.0',
    'SWIFT_VERSION': '5.0',
    'SWIFT_EMIT_LOC_STRINGS': 'NO',
    'GENERATE_INFOPLIST_FILE': 'YES',
    'INFOPLIST_KEY_ITSAppUsesNonExemptEncryption': 'NO',
}

TARGETS = [
    dict(
        name='RunCoach', product='RunCoach.app', type='com.apple.product-type.application',
        folders=['App', 'Shared'],
        script=('Copy web app', COPY_WEB),
        embed=[('RunCoachWidget', 13, ''), ('RunCoachWatch', 16, '$(CONTENTS_FOLDER_PATH)/Watch')],
        settings={
            'SDKROOT': 'iphoneos', 'IPHONEOS_DEPLOYMENT_TARGET': '18.0', 'TARGETED_DEVICE_FAMILY': '1',
            'PRODUCT_BUNDLE_IDENTIFIER': APP_ID, 'PRODUCT_NAME': '$(TARGET_NAME)',
            'CODE_SIGN_ENTITLEMENTS': 'RunCoach.entitlements', 'INFOPLIST_FILE': 'App-Info.plist',
            'ASSETCATALOG_COMPILER_APPICON_NAME': 'AppIcon', 'ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME': 'AccentColor',
            'INFOPLIST_KEY_CFBundleDisplayName': '"Run Coach"',
            'INFOPLIST_KEY_NSHealthShareUsageDescription': '"Run Coach reads your runs, heart rate, routes and daily health values to fill in your training log. It never changes anything in Health."',
            'INFOPLIST_KEY_NSHealthUpdateUsageDescription': '"Run Coach saves strength sessions you do with its strength player as workouts, and how hard each run felt as its effort, so they show in the Fitness app. It never changes anything else."',
            'INFOPLIST_KEY_UISupportedInterfaceOrientations': 'UIInterfaceOrientationPortrait',
            'INFOPLIST_KEY_UIApplicationSceneManifest_Generation': 'YES',
            'LD_RUNPATH_SEARCH_PATHS': '("$(inherited)", "@executable_path/Frameworks")',
            'ENABLE_USER_SCRIPT_SANDBOXING': 'NO',
        },
    ),
    dict(
        name='RunCoachWidget', product='RunCoachWidget.appex', type='com.apple.product-type.app-extension',
        folders=['Widget', 'Shared'],
        settings={
            'SDKROOT': 'iphoneos', 'IPHONEOS_DEPLOYMENT_TARGET': '18.0', 'TARGETED_DEVICE_FAMILY': '1',
            'PRODUCT_BUNDLE_IDENTIFIER': APP_ID + '.widget', 'PRODUCT_NAME': '$(TARGET_NAME)',
            'CODE_SIGN_ENTITLEMENTS': 'RunCoachWidget.entitlements', 'INFOPLIST_FILE': 'Widget-Info.plist',
            'INFOPLIST_KEY_CFBundleDisplayName': '"Run Coach"',
            'SKIP_INSTALL': 'YES', 'APPLICATION_EXTENSION_API_ONLY': 'YES',
            'LD_RUNPATH_SEARCH_PATHS': '("$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks")',
        },
    ),
    dict(
        name='RunCoachWatch', product='RunCoachWatch.app', type='com.apple.product-type.application',
        folders=['Watch', 'Shared'],
        settings={
            'SDKROOT': 'watchos', 'WATCHOS_DEPLOYMENT_TARGET': '11.0', 'TARGETED_DEVICE_FAMILY': '4',
            'PRODUCT_BUNDLE_IDENTIFIER': APP_ID + '.watchkitapp', 'PRODUCT_NAME': '$(TARGET_NAME)',
            'INFOPLIST_KEY_CFBundleDisplayName': '"Run Coach"',
            'INFOPLIST_KEY_WKCompanionAppBundleIdentifier': APP_ID,
            'INFOPLIST_KEY_WKRunsIndependentlyOfCompanionApp': 'NO',
            'CODE_SIGN_ENTITLEMENTS': 'RunCoachWatch.entitlements', 'INFOPLIST_FILE': 'Watch-Info.plist',
            'INFOPLIST_KEY_NSHealthShareUsageDescription': '"Run Coach reads your heart rate during a workout to show it live."',
            'INFOPLIST_KEY_NSHealthUpdateUsageDescription': '"Run Coach saves the workouts you do in it on your Watch (strength sessions and test runs) to Apple Health, so they show in the Fitness app."',
            'INFOPLIST_KEY_UISupportedInterfaceOrientations': 'UIInterfaceOrientationPortrait',
            'ASSETCATALOG_COMPILER_APPICON_NAME': 'AppIcon',
            'SKIP_INSTALL': 'YES',
            'LD_RUNPATH_SEARCH_PATHS': '("$(inherited)", "@executable_path/Frameworks")',
        },
    ),
]
# Only targets whose folder exists are written, so the project can grow step by step.
TARGETS = [t for t in TARGETS if os.path.isdir(os.path.join(HERE, t['folders'][0]))]
NAMES = {t['name'] for t in TARGETS}


def oid(*parts):
    return hashlib.md5('/'.join(parts).encode()).hexdigest()[:24].upper()


def q(v):
    v = str(v)
    if v.startswith('"') or v.startswith('('):
        return v
    safe = all(c.isalnum() or c in '._/-' for c in v) and v
    return v if safe else '"' + v.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n') + '"'


def settings_block(d, indent='\t\t\t\t'):
    return ''.join(f'{indent}{k} = {q(v)};\n' for k, v in sorted(d.items()))


objs = {}
project = oid('project')
main_group = oid('group', 'main')
products_group = oid('group', 'products')
folders = sorted({f for t in TARGETS for f in t['folders']})
extra_files = [f for f in ['RunCoach.entitlements', 'RunCoachWidget.entitlements', 'App-Info.plist', 'Widget-Info.plist', 'make_project.py']
               if os.path.exists(os.path.join(HERE, f))]

out = ['// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = 77;\n\tobjects = {\n\n']

# File references: products and loose files.
out.append('/* Begin PBXFileReference section */\n')
for t in TARGETS:
    ext = 'wrapper.app-extension' if t['product'].endswith('.appex') else 'wrapper.application'
    out.append(f'\t\t{oid("product", t["name"])} = {{isa = PBXFileReference; explicitFileType = {ext}; includeInIndex = 0; path = {t["product"]}; sourceTree = BUILT_PRODUCTS_DIR; }};\n')
for f in extra_files:
    out.append(f'\t\t{oid("file", f)} = {{isa = PBXFileReference; path = {q(f)}; sourceTree = "<group>"; }};\n')
out.append('/* End PBXFileReference section */\n\n')

# Synchronized folders.
out.append('/* Begin PBXFileSystemSynchronizedRootGroup section */\n')
for f in folders:
    out.append(f'\t\t{oid("folder", f)} = {{isa = PBXFileSystemSynchronizedRootGroup; path = {f}; sourceTree = "<group>"; }};\n')
out.append('/* End PBXFileSystemSynchronizedRootGroup section */\n\n')

# Build files for embedding products into the iPhone app.
out.append('/* Begin PBXBuildFile section */\n')
for t in TARGETS:
    for child, _, _ in t.get('embed', []):
        if child in NAMES:
            out.append(f'\t\t{oid("embedfile", t["name"], child)} = {{isa = PBXBuildFile; fileRef = {oid("product", child)}; settings = {{ATTRIBUTES = (RemoveHeadersOnCopy, ); }}; }};\n')
out.append('/* End PBXBuildFile section */\n\n')

# Proxies and dependencies.
out.append('/* Begin PBXContainerItemProxy section */\n')
for t in TARGETS:
    for child, _, _ in t.get('embed', []):
        if child in NAMES:
            out.append(f'\t\t{oid("proxy", t["name"], child)} = {{isa = PBXContainerItemProxy; containerPortal = {project}; proxyType = 1; remoteGlobalIDString = {oid("target", child)}; remoteInfo = {child}; }};\n')
out.append('/* End PBXContainerItemProxy section */\n\n')
out.append('/* Begin PBXTargetDependency section */\n')
for t in TARGETS:
    for child, _, _ in t.get('embed', []):
        if child in NAMES:
            out.append(f'\t\t{oid("dep", t["name"], child)} = {{isa = PBXTargetDependency; target = {oid("target", child)}; targetProxy = {oid("proxy", t["name"], child)}; }};\n')
out.append('/* End PBXTargetDependency section */\n\n')

# Build phases.
out.append('/* Begin PBXCopyFilesBuildPhase section */\n')
for t in TARGETS:
    for child, spec, path in t.get('embed', []):
        if child in NAMES:
            out.append(f'\t\t{oid("embed", t["name"], child)} = {{isa = PBXCopyFilesBuildPhase; buildActionMask = 2147483647; dstPath = {q(path) if path else q("")}; dstSubfolderSpec = {spec}; files = ({oid("embedfile", t["name"], child)}, ); name = {q("Embed " + child)}; runOnlyForDeploymentPostprocessing = 0; }};\n')
out.append('/* End PBXCopyFilesBuildPhase section */\n\n')
for kind, isa in [('sources', 'PBXSourcesBuildPhase'), ('frameworks', 'PBXFrameworksBuildPhase'), ('resources', 'PBXResourcesBuildPhase')]:
    out.append(f'/* Begin {isa} section */\n')
    for t in TARGETS:
        out.append(f'\t\t{oid(kind, t["name"])} = {{isa = {isa}; buildActionMask = 2147483647; files = ( ); runOnlyForDeploymentPostprocessing = 0; }};\n')
    out.append(f'/* End {isa} section */\n\n')
out.append('/* Begin PBXShellScriptBuildPhase section */\n')
for t in TARGETS:
    if 'script' in t:
        name, body = t['script']
        out.append(f'\t\t{oid("script", t["name"])} = {{isa = PBXShellScriptBuildPhase; alwaysOutOfDate = 1; buildActionMask = 2147483647; files = ( ); inputPaths = ( ); name = {q(name)}; outputPaths = ( ); runOnlyForDeploymentPostprocessing = 0; shellPath = /bin/sh; shellScript = {q(body)}; }};\n')
out.append('/* End PBXShellScriptBuildPhase section */\n\n')

# Groups.
out.append('/* Begin PBXGroup section */\n')
children = [oid('folder', f) for f in folders] + [oid('file', f) for f in extra_files] + [products_group]
out.append(f'\t\t{main_group} = {{isa = PBXGroup; children = ({", ".join(children)}, ); sourceTree = "<group>"; }};\n')
out.append(f'\t\t{products_group} = {{isa = PBXGroup; children = ({", ".join(oid("product", t["name"]) for t in TARGETS)}, ); name = Products; sourceTree = "<group>"; }};\n')
out.append('/* End PBXGroup section */\n\n')

# Targets.
out.append('/* Begin PBXNativeTarget section */\n')
for t in TARGETS:
    phases = [oid('sources', t['name']), oid('frameworks', t['name']), oid('resources', t['name'])]
    if 'script' in t:
        phases.append(oid('script', t['name']))
    phases += [oid('embed', t['name'], c) for c, _, _ in t.get('embed', []) if c in NAMES]
    deps = [oid('dep', t['name'], c) for c, _, _ in t.get('embed', []) if c in NAMES]
    out.append(f'\t\t{oid("target", t["name"])} = {{isa = PBXNativeTarget; buildConfigurationList = {oid("cfglist", t["name"])}; '
               f'buildPhases = ({", ".join(phases)}, ); buildRules = ( ); dependencies = ({"".join(d + ", " for d in deps)}); '
               f'fileSystemSynchronizedGroups = ({", ".join(oid("folder", f) for f in t["folders"])}, ); name = {t["name"]}; '
               f'productName = {t["name"]}; productReference = {oid("product", t["name"])}; productType = {q(t["type"])}; }};\n')
out.append('/* End PBXNativeTarget section */\n\n')

# Capabilities Xcode registers with Apple when it makes the signing profiles.
CAPS = {'RunCoach': ['com.apple.HealthKit', 'com.apple.Keychain'], 'RunCoachWidget': ['com.apple.Keychain']}
target_attrs = ' '.join(
    f'{oid("target", t["name"])} = {{CreatedOnToolsVersion = 27.3; SystemCapabilities = {{' + ' '.join(f'{c} = {{enabled = 1; }};' for c in CAPS.get(t['name'], [])) + '}; };'
    for t in TARGETS)

# Project.
out.append('/* Begin PBXProject section */\n')
out.append(f'\t\t{project} = {{isa = PBXProject; attributes = {{BuildIndependentTargetsInParallel = 1; LastSwiftUpdateCheck = 2730; LastUpgradeCheck = 2730; TargetAttributes = {{{target_attrs}}}; }}; '
           f'buildConfigurationList = {oid("cfglist", "project")}; developmentRegion = en; hasScannedForEncodings = 0; knownRegions = (en, Base, ); '
           f'mainGroup = {main_group}; minimizedProjectReferenceProxies = 1; preferredProjectObjectVersion = 77; productRefGroup = {products_group}; '
           f'projectDirPath = ""; projectRoot = ""; targets = ({", ".join(oid("target", t["name"]) for t in TARGETS)}, ); }};\n')
out.append('/* End PBXProject section */\n\n')

# Build configurations.
out.append('/* Begin XCBuildConfiguration section */\n')
proj_base = {'ALWAYS_SEARCH_USER_PATHS': 'NO', 'CLANG_ENABLE_MODULES': 'YES', 'COPY_PHASE_STRIP': 'NO', 'ENABLE_STRICT_OBJC_MSGSEND': 'YES'}
proj_cfg = {
    'Debug': {**proj_base, 'DEBUG_INFORMATION_FORMAT': 'dwarf', 'ENABLE_TESTABILITY': 'YES', 'GCC_OPTIMIZATION_LEVEL': '0', 'ONLY_ACTIVE_ARCH': 'YES',
              'SWIFT_ACTIVE_COMPILATION_CONDITIONS': 'DEBUG', 'SWIFT_OPTIMIZATION_LEVEL': '"-Onone"'},
    'Release': {**proj_base, 'DEBUG_INFORMATION_FORMAT': '"dwarf-with-dsym"', 'SWIFT_COMPILATION_MODE': 'wholemodule', 'VALIDATE_PRODUCT': 'YES'},
}
for cfg, d in proj_cfg.items():
    out.append(f'\t\t{oid("cfg", "project", cfg)} = {{\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {{\n{settings_block(d)}\t\t\t}};\n\t\t\tname = {cfg};\n\t\t}};\n')
for t in TARGETS:
    for cfg in ['Debug', 'Release']:
        d = {**COMMON, **t['settings']}
        out.append(f'\t\t{oid("cfg", t["name"], cfg)} = {{\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {{\n{settings_block(d)}\t\t\t}};\n\t\t\tname = {cfg};\n\t\t}};\n')
out.append('/* End XCBuildConfiguration section */\n\n')

out.append('/* Begin XCConfigurationList section */\n')
for owner in ['project'] + [t['name'] for t in TARGETS]:
    out.append(f'\t\t{oid("cfglist", owner)} = {{isa = XCConfigurationList; buildConfigurations = ({oid("cfg", owner, "Debug")}, {oid("cfg", owner, "Release")}, ); '
               f'defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; }};\n')
out.append('/* End XCConfigurationList section */\n')
out.append(f'\t}};\n\trootObject = {project};\n}}\n')

os.makedirs(os.path.join(HERE, 'RunCoach.xcodeproj'), exist_ok=True)
with open(os.path.join(HERE, 'RunCoach.xcodeproj', 'project.pbxproj'), 'w') as fh:
    fh.write(''.join(out))
print('Wrote project with targets:', ', '.join(t['name'] for t in TARGETS))
