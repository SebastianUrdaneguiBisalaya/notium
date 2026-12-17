use std::{error::Error, fs, path::Path};

fn main() -> Result<(), Box<dyn Error>> {
    let bindings =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../packages/ipc/src/bindings.ts");
    notium_desktop::ipc().export(specta_typescript::Typescript::default(), &bindings)?;

    // Specta leaves trailing spaces on documented union members.
    let generated = fs::read_to_string(&bindings)?;
    let mut normalized = String::with_capacity(generated.len());
    for line in generated.lines() {
        normalized.push_str(line.trim_end());
        normalized.push('\n');
    }
    fs::write(bindings, normalized)?;
    Ok(())
}
