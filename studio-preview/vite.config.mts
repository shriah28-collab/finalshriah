import {defineConfig} from "vite";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import {resolve} from "node:path";
const mock=resolve("studio-preview/fixture.ts");
export default defineConfig({plugins:[react(),tailwind()],resolve:{alias:[
 ...["@tanstack/react-router","@/integrations/supabase/client","@/hooks/use-auth","@/hooks/use-working-date","@/hooks/use-user-access","@/lib/permission-warning","@/lib/ahsan-account-pdf"].map(find=>({find,replacement:mock})),
 {find:"@",replacement:resolve("src")} ]},build:{outDir:"wallet-preview-build",emptyOutDir:true,assetsInlineLimit:100000000,rollupOptions:{input:resolve("studio-preview/index.html"),output:{inlineDynamicImports:true}}}});