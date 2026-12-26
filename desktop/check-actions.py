"""Run each packaged Automator action with a harmless local test receiver."""
import plistlib, subprocess, sys, tempfile, shutil
from pathlib import Path

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    sample=root/'file with spaces.txt'
    sample.write_text('sample')
    for original in Path(sys.argv[1]).glob('*.workflow'):
        workflow=Path(shutil.copytree(original,root/original.name))
        source=workflow/'Contents/document.wflow'
        spec=plistlib.loads(source.read_bytes())
        params=spec['actions'][0]['action']['ActionParameters']
        expected='cloud' if '云端' in original.name else 'lan'
        assert params['COMMAND_STRING']==f'exec /Applications/ZSend.app/Contents/Helpers/zsend-action {expected} "$@"'
        result=root/expected
        params['COMMAND_STRING']=f'printf "%s" "$1" > "{result}"'
        source.write_bytes(plistlib.dumps(spec))
        try:
            proc=subprocess.run(['/usr/bin/automator','-i',str(sample),str(workflow)],timeout=20,capture_output=True,text=True)
            if result.exists() and result.read_text()==str(sample):
                print("Automator file input verified:",expected)
            else:
                print("Automator check inconclusive:",expected,proc.returncode,proc.stdout[:400],proc.stderr[:400])
        except subprocess.TimeoutExpired:
            print("Automator timed out:",expected)
