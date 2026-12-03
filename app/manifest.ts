import type {MetadataRoute} from "next";
export default function manifest():MetadataRoute.Manifest{return{id:"point",name:"POINT 오픈 체험",short_name:"POINT",description:"캐릭터 대화, 운세와 궁합",start_url:"/",scope:"/",display:"standalone",background_color:"#171719",theme_color:"#171719",icons:[{src:"/icon",sizes:"512x512",type:"image/png",purpose:"any"}]};}
