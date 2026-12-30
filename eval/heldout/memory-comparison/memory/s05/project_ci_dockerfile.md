---
name: CI still builds old image
description: The slim Dockerfile is done, but CI still builds Dockerfile.ci, so the registry keeps getting the 2.3 GB image
type: project
---

The new multi-stage `Dockerfile` brought the image from 2.3 GB to 241 MB, but CI still uses the old `Dockerfile.ci`.

Remaining step, suggested to the user but neither confirmed nor started: point `.github/workflows/build.yml` at the new `Dockerfile` and delete `Dockerfile.ci`.
