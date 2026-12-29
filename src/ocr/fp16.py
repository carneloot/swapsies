"""Stores the PaddleOCR models' weights as 16-bit floats, which halves the files the extension ships.

Each weight becomes an fp16 initializer followed by a Cast back to fp32, so inference still runs in
fp32: ONNX Runtime folds the casts when it loads the model. On the test frames the results matched
the fp32 models exactly. 8-bit quantization was tried and rejected: it lost spaces, "°" and digits.

Sources (Apache 2.0, https://github.com/PaddlePaddle/PaddleOCR), as converted to ONNX in
https://huggingface.co/monkt/paddleocr-onnx:
  det.onnx  detection/v3/det.onnx         PP-OCRv3 mobile detection
  rec.onnx  languages/english/rec.onnx    PP-OCRv5 mobile English recognition
  dict.txt  languages/english/dict.txt

Usage: uv run --with onnx python src/ocr/fp16.py <in.onnx> <out.onnx>
"""

import sys

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

model = onnx.load(sys.argv[1])
graph = model.graph
casts = []
for node in list(graph.node):
    # Paddle's export keeps weights in Constant nodes rather than initializers.
    if node.op_type != "Constant" or len(node.attribute) != 1 or node.attribute[0].name != "value":
        continue
    weights = numpy_helper.to_array(node.attribute[0].t)
    if weights.dtype != np.float32 or weights.size < 64:
        continue
    half = numpy_helper.from_array(weights.astype(np.float16), node.output[0] + "__f16")
    graph.initializer.append(half)
    casts.append(helper.make_node("Cast", [half.name], [node.output[0]], to=TensorProto.FLOAT))
    graph.node.remove(node)
nodes = list(graph.node)
del graph.node[:]
graph.node.extend(casts + nodes)
onnx.save(model, sys.argv[2])
