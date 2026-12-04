"""Build the C++ core as the Python extension `mattermap_core`.

    python setup.py build_ext --inplace
"""
from pybind11.setup_helpers import Pybind11Extension, build_ext
from setuptools import setup

ext = Pybind11Extension(
    "mattermap_core",
    ["core/strings.cpp", "core/material.cpp", "core/algorithms.cpp", "core/bindings.cpp"],
    include_dirs=["core"],
    cxx_std=17,
    extra_compile_args=["-O2"],
)

setup(name="mattermap_core", version="1.0.0", ext_modules=[ext], cmdclass={"build_ext": build_ext})
