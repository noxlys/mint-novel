const o=new Set(["零基础","小学新课标","KET","PET","FCE"]),E="小学";function s(t){if(!t||!t.length)return t;let n=!1;const r=[];for(const e of t)o.has(e)?n=!0:r.push(e);return n?[E,...r]:t}export{s as n};
