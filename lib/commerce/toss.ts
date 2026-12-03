import { z } from "zod";
// Only retain the minimal reconciliation projection, never card/account details.
export const paymentSchema = z.object({
  paymentKey:z.string().min(1).max(200),orderId:z.string().min(6).max(64),mId:z.string(),currency:z.literal("KRW"),
  totalAmount:z.number().int().positive(),balanceAmount:z.number().int().nonnegative(),
  status:z.enum(["READY","IN_PROGRESS","WAITING_FOR_DEPOSIT","DONE","CANCELED","PARTIAL_CANCELED","ABORTED","EXPIRED"]),
  method:z.string().nullable().optional(),receipt:z.object({url:z.string().url()}).nullable().optional(),
  cancels:z.array(z.object({cancelAmount:z.number().int().positive(),transactionKey:z.string(),cancelStatus:z.string().optional()})).nullable().optional(),
});
export type Payment = z.infer<typeof paymentSchema>;
export interface PaymentProvider {
  confirm(input:{orderId:string;paymentKey:string;amount:number},key:string):Promise<Payment>;
  get(orderId:string):Promise<Payment>;
  cancel(paymentKey:string,amount:number,key:string):Promise<Payment>;
}
export class PaymentProviderError extends Error {
  constructor(public code:string, public uncertain:boolean) { super(code); }
}
export class TossProvider implements PaymentProvider {
  constructor(private secret:string,private environment:"test"|"live",private transport:typeof fetch=fetch){
    if(!secret.startsWith(environment==="live"?"live_gsk_":"test_gsk_"))throw new Error("payment_environment_mismatch");
  }
  private async call(path:string,body?:unknown,key?:string):Promise<Payment>{
    let response:Response;
    try{response=await this.transport(`https://api.tosspayments.com/v1/payments${path}`,{method:body?"POST":"GET",headers:{Authorization:`Basic ${Buffer.from(`${this.secret}:`).toString("base64")}`,"Content-Type":"application/json",...(key?{"Idempotency-Key":key}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),cache:"no-store"});}
    catch{throw new PaymentProviderError("provider_timeout",true);}
    if(!response.ok){const error=await response.json().catch(()=>null);const code=typeof error?.code==="string" && /^[A-Z0-9_]{1,80}$/.test(error.code)?error.code:"provider_error";throw new PaymentProviderError(code,response.status>=500||response.status===429);}
    const parsed=paymentSchema.safeParse(await response.json().catch(()=>null));if(!parsed.success)throw new PaymentProviderError("provider_response_invalid",true);return parsed.data;
  }
  confirm(input:{orderId:string;paymentKey:string;amount:number},key:string){return this.call("/confirm",input,key);}
  get(orderId:string){return this.call(`/orders/${encodeURIComponent(orderId)}`);}
  cancel(paymentKey:string,amount:number,key:string){return this.call(`/${encodeURIComponent(paymentKey)}/cancel`,{cancelAmount:amount,cancelReason:"고객 미사용 포인트 환불",currency:"KRW"},key);}
}
export function tossProvider(environment:string):PaymentProvider {
  // Deliberately no fake approval fallback when keys are absent.
  if(environment!=="live"&&environment!=="test")throw new Error("payment_environment_mismatch");
  const secret=process.env.TOSS_SECRET_KEY;if(!secret)throw new Error("payments_disabled");
  return new TossProvider(secret,environment);
}
