import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.DecompInterface;
import ghidra.program.model.listing.Function;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class GenieReport extends GhidraScript {
    public void run() throws Exception {
        DecompInterface decompiler = new DecompInterface();
        try (PrintWriter out = new PrintWriter(getScriptArgs()[0], StandardCharsets.UTF_8)) {
            if (!decompiler.openProgram(currentProgram)) throw new IOException("Cannot open program");
            out.println("Architecture " + currentProgram.getLanguageID());
            int count = 0;
            for (Function fn : currentProgram.getFunctionManager().getFunctions(true)) {
                if (monitor.isCancelled() || ++count > 40) break;
                out.println("Function " + fn.getEntryPoint() + " " + fn.getName());
                for (Function target : fn.getCalledFunctions(monitor))
                    out.println("Call " + fn.getName() + " -> " + target.getName());
                var result = decompiler.decompileFunction(fn, 5, monitor);
                if (result.decompileCompleted() && result.getDecompiledFunction()!=null) {
                    String code = result.getDecompiledFunction().getC();
                    out.println(code.substring(0, Math.min(code.length(), 4096)));
                } else out.println("Pseudocode unavailable");
            }
        } finally { decompiler.dispose(); }
    }
}
