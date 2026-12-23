"""Tessellate an IGES/STEP CAD file into an STL with gmsh.  usage: iges_to_stl.py in.iges out.stl [mesh_size_factor]"""
import sys
import gmsh

src, dst = sys.argv[1], sys.argv[2]
factor = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
gmsh.initialize()
gmsh.option.setNumber("General.Terminal", 0)
gmsh.option.setNumber("General.NumThreads", 8)
gmsh.model.occ.importShapes(src)
gmsh.model.occ.synchronize()
x0, y0, z0, x1, y1, z1 = gmsh.model.getBoundingBox(-1, -1)
diag = ((x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2) ** 0.5
print("bbox", [round(v, 2) for v in (x0, y0, z0, x1, y1, z1)], "surfaces", len(gmsh.model.getEntities(2)))
# Coarse triangles on flat faces, finer where surfaces curve.
gmsh.option.setNumber("Mesh.MeshSizeMax", diag / 40 * factor)
gmsh.option.setNumber("Mesh.MeshSizeMin", diag / 2500 * factor)
gmsh.option.setNumber("Mesh.MeshSizeFromCurvature", 8)
gmsh.option.setNumber("Mesh.Algorithm", 1)
gmsh.model.mesh.generate(2)
gmsh.option.setNumber("Mesh.Binary", 1)
gmsh.write(dst)
print("wrote", dst)
gmsh.finalize()
