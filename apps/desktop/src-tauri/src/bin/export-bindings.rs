use std::{error::Error, path::Path};

fn main() -> Result<(), Box<dyn Error>> {
    let bindings =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../packages/ipc/src/bindings.ts");
    notium_desktop::ipc().export(specta_typescript::Typescript::default(), bindings)?;
    Ok(())
}
