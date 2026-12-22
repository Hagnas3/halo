#!/bin/sh
# Publishes the built APK as the newest version. The "updates" branch is
# replaced each time, so old APKs don't pile up in the project.
set -eu
cd "$(dirname "$0")"
apk=app/build/app/outputs/flutter-apk/app-release.apk
version=$(sed -n "s/^const appVersion = '\(.*\)';/\1/p" app/lib/version.dart)
grep -q "^version: $version+" app/pubspec.yaml || { echo "pubspec.yaml and version.dart disagree" >&2; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp "$apk" "$tmp/Halo.apk"
printf '{"version": "%s", "sha256": "%s", "size": %s}\n' "$version" "$(sha256sum "$apk" | cut -d' ' -f1)" "$(wc -c < "$apk" | tr -d ' ')" > "$tmp/latest.json"
url=$(git remote get-url origin)
name=$(git log -1 --format=%an) mail=$(git log -1 --format=%ae)
cd "$tmp"
git init -q -b updates
git add Halo.apk latest.json
git -c user.name="$name" -c user.email="$mail" commit -qm "Halo $version"
git push -q --force "$url" updates
echo "Published $version"
