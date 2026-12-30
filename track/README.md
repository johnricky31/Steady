Body and hand tracking by Google MediaPipe (Apache License 2.0, see LICENSE).
`vision_bundle.mjs` and the wasm files come from @mediapipe/tasks-vision 1.4.0. `pose.task` and `hand.task` hold the lite models from @mediapipe/pose 0.5 and @mediapipe/hands 0.4, repackaged with the input settings the tracker needs. Everything runs on the phone. No video leaves it.
