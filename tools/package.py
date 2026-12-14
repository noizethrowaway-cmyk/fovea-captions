#!/usr/bin/env python3
"""
Build Fovea's zips from the extension/ folder (v1.13). Python 3, no packages.

    python3 tools/package.py [output-folder]      (default: dist/)

Makes:
  fovea-captions-<version>-webstore.zip     Chrome Web Store and Microsoft Edge
                                            Add-ons (the same file works for both)
  Fovea_Captions_Chrome_Extension_v<version>.zip
                                            the folder to "Load unpacked", with docs
  fovea-captions-<version>-web-video-test.zip
                                            TEST BUILD ONLY (not for a store): also
                                            reads subtitle tracks of HTML5 videos on
                                            other sites, so it asks to run on all sites
"""
import json
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = os.path.join(ROOT, 'extension')

# Files the browser needs (the store build ships only these and the docs).
RUNTIME = [
    'manifest.json', 'background.js', 'content.js', 'engine.js', 'track-hook.js',
    'i18n.js', 'i18n-es.js', 'i18n-fr.js', 'adapters/youtube.js',
]
DOCS = ['README.md', 'PRIVACY.md', 'CHANGELOG.md']
DEV_DOCS = DOCS + ['ROADMAP.md', 'ENGINEERING_REPORT.md', 'TESTING.md']
FOLDERS = ['icons', 'fonts', '_locales']


def folder_files(folder):
    out = []
    for base, _dirs, files in os.walk(os.path.join(EXT, folder)):
        for name in sorted(files):
            if name.startswith('.'):
                continue
            out.append(os.path.relpath(os.path.join(base, name), EXT).replace(os.sep, '/'))
    return sorted(out)


def write_zip(path, files, prefix='', manifest=None):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for rel in files:
            arc = prefix + rel
            if rel == 'manifest.json' and manifest is not None:
                z.writestr(arc, json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
            else:
                z.write(os.path.join(EXT, rel), arc)
    print(f'{os.path.relpath(path, ROOT)}  ({len(files)} files)')


def web_video_manifest(manifest):
    """The test build: the YouTube scripts as before, plus the HTML5 adapter everywhere else."""
    m = json.loads(json.dumps(manifest))
    m['name'] = 'Fovea Captions (web video test)'
    m['description'] = 'TEST BUILD. Fovea for YouTube, plus the subtitle tracks of HTML5 videos on other sites.'
    youtube_scripts = m['content_scripts'][1]['js']
    web_scripts = [name for name in youtube_scripts if name != 'adapters/youtube.js']
    web_scripts.insert(web_scripts.index('content.js'), 'adapters/html5.js')
    m['content_scripts'].append({
        'matches': ['http://*/*', 'https://*/*'],
        'exclude_matches': ['https://www.youtube.com/*'],
        'js': web_scripts,
        'run_at': 'document_idle',
    })
    m['web_accessible_resources'][0]['matches'] = ['http://*/*', 'https://*/*']
    return m


def main():
    out_dir = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'dist'))
    os.makedirs(out_dir, exist_ok=True)
    manifest = json.load(open(os.path.join(EXT, 'manifest.json'), encoding='utf-8'))
    version = manifest['version']
    short = '.'.join(version.split('.')[:2])
    extra = [f for folder in FOLDERS for f in folder_files(folder)]
    missing = [f for f in RUNTIME + DEV_DOCS + ['adapters/html5.js'] if not os.path.exists(os.path.join(EXT, f))]
    if missing:
        sys.exit(f'missing files: {missing}')

    write_zip(os.path.join(out_dir, f'fovea-captions-{version}-webstore.zip'), RUNTIME + extra + DOCS)
    write_zip(os.path.join(out_dir, f'Fovea_Captions_Chrome_Extension_v{version}.zip'),
              RUNTIME + extra + DEV_DOCS, prefix=f'fovea-captions-extension-v{short}/')
    write_zip(os.path.join(out_dir, f'fovea-captions-{version}-web-video-test.zip'),
              RUNTIME + ['adapters/html5.js'] + extra + DOCS,
              prefix=f'fovea-captions-web-video-test-v{short}/', manifest=web_video_manifest(manifest))


if __name__ == '__main__':
    main()
