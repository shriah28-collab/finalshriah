import React from "react";
import {createRoot} from "react-dom/client";
import {Toaster} from "sonner";
import {Route} from "../src/routes/_app/ahsan-account";
import "../src/styles.css";
import {fixture} from "./fixture";
const Wallet = Route.options.component;
function Demo(){
 return <><header style={{background:"#143e35",color:"white",padding:"12px 16px",fontSize:14}}><strong>Studio Preview · sample data only</strong><p style={{fontSize:12,margin:"4px 0"}}>Try “Coffee”, “পুরোনো”, “125”, “Demo Shop”. No production connection.</p><button style={{border:"1px solid #fff",borderRadius:6,padding:"3px 8px"}} onClick={()=>{fixture.failNext=true}}>Simulate next search failure</button></header><main style={{maxWidth:760,margin:"0 auto",padding:16}}><Wallet /></main><Toaster /></>;
}
createRoot(document.getElementById("root")!).render(<Demo/>);