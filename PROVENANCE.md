# Source provenance · Dec 13, 2026

This snapshot comes from private revision `a5a49fe53e9f09a723b9f16501fb960d7a09e953`. Run `sha256sum -c SHA256SUMS` from the repository root to verify the exported files. The manifest excludes itself.

Exact development began Dec 5, 2026. Dated commit list: [docs/HISTORY.md](docs/HISTORY.md). The signed Android v1.0.1 build 2 came from private run 48654207975 on revision `ae50ee7934e50e4dc97751487923466499e390ae` (Git tree `07f34b7e963ff8bacbf1149381ca9791c81ae85c`). [Download the original build source](docs/build-2.tar.gz). Extract it separately for inspection. Its workflows are historical and require private infrastructure.

The original APK SHA-256 is `6856940ebf48e6aad373fb246fcd50b2089b716bbc3a50d0c305e741c57ed4aa`. This export did not build or sign it. The Dec 12 source includes a later server response for expired approvals, regression tests, an updated guide, artwork and demo tooling. The Dec 13 source also checks saved payment references and handles delayed transaction details. These changes do not appear in the signed APK. Only ordinary CI remains active. Historical automation is available under [docs/workflows](docs/workflows).
