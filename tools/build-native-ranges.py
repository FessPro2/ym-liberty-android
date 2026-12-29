#!/usr/bin/env python3
"""Compile native Java into smali using the public Apktool CLI."""
from pathlib import Path
import os,subprocess,tempfile,shutil,zipfile
root=Path(__file__).resolve().parent.parent
android=Path(os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT') or (Path.home()/'Android'))
jar=android/'platforms/android-34/android.jar'
with tempfile.TemporaryDirectory() as tmp:
 tmp=Path(tmp);classes=tmp/'classes';dex=tmp/'dex';smali=tmp/'smali'
 classes.mkdir();dex.mkdir()
 subprocess.run(['javac','--release','8','-Xlint:-options','-cp',str(jar),'-d',str(classes),*[str(p) for p in (root/'native-src').rglob('*.java')]],check=True)
 subprocess.run([str(android/'build-tools/34.0.0'/('d8.bat' if os.name=='nt' else 'd8')),'--min-api','26','--lib',str(jar),'--output',str(dex),*[str(p) for p in classes.rglob('*.class')]],check=True)
 # Avoid depending on the internal baksmali classes bundled in Apktool.
 archive=tmp/'native.apk'
 with zipfile.ZipFile(archive,'w') as package:
  package.write(dex/'classes.dex','classes.dex')
 decoded=tmp/'decoded'
 subprocess.run(['java','-jar',str(root/'apktool.jar'),'d','-r','-f',str(archive),'-o',str(decoded)],check=True)
 smali=decoded/'smali'
 if not list(smali.rglob('OfflineRangeResponse.smali')): raise SystemExit('Native range helper was not generated')
 for file in smali.rglob('*.smali'):
  target=root/'android_app/smali'/file.relative_to(smali)
  target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(file,target)
 print('Generated native smali.')
