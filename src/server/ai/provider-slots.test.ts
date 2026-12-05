import { expect, it } from "vitest";
import { readProvider } from "./provider-slots";

it("preserves legacy slots and applies only the selected override",()=>{
  const env={FREE_LLM_BASE_URL:"https://example.test/v1",FREE_LLM_API_KEY:"old",FREE_LLM_MODEL:"legacy"};
  expect(readProvider(1,env)?.model).toBe("legacy");
  const setting={slot:1,enabled:true,base:"https://api.groq.com/openai/v1",model:"updated",key:"test"};
  expect(readProvider(1,{...env,FREE_LLM_CONFIG:JSON.stringify(setting)})?.model).toBe("updated");
  expect(readProvider(1,{...env,FREE_LLM_CONFIG:'{"enabled":false,"slot":1}'})).toBeNull();
  expect(readProvider(1,{...env,FREE_LLM_CONFIG:"invalid"})).toBeNull();
});
