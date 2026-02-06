import React from "react";

// Stylized CRACKER WALLET logo, inspired by XENA style
export default function CrackerLogo({ style = {}, className = "xena-logo" }) {
  return (
    <div className={className} style={{...style, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
     
       
        
    
      {/* Logo image below CRACKER text */}
      <img 
        src="/logo.png" 
        alt="Cracker Wallet Logo" 
        width="154" 
        height="154" 

      />
    </div>
  );
}
