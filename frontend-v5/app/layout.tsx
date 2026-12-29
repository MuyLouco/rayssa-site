import type {Metadata} from "next";
import {GeistSans} from "geist/font/sans";
import "@fontsource-variable/manrope";
import "./production.css";
export const metadata:Metadata={title:"Rayssa — sua plataforma de grupos",description:"Rayssa — plataforma de gestão de grupos.",robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR" className={GeistSans.variable}><body>{children}</body></html>}
