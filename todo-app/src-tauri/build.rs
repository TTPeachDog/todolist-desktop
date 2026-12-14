fn main() {
    // 前端产物变了要重新内嵌到 exe（否则 cargo 认为源码没变，跳过重编译）
    println!("cargo:rerun-if-changed=../dist");
    tauri_build::build()
}
