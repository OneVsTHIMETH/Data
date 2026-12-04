/* Vehicle Parts Management System — category-scoped master options + stock inventory */
const createClient = window.supabase?.createClient;
let db=null, parts=(Array.isArray(window.INITIAL_PARTS)?window.INITIAL_PARTS:[]), inventory=[], customOptions=[], inventorySelections={}, page=1, pageSize=50;
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const split=s=>String(s||"").split(";").map(x=>x.trim()).filter(Boolean);
// Position master cells often store several choices in one cell, e.g. "Front / Rear".
// Convert every slash/semicolon-separated entry into its own selectable dropdown value.
const splitPosition=s=>String(s||"").split(/[;\/]/).map(x=>x.trim()).filter(Boolean);
const splitColors=s=>String(s||"").split(/[;,]/).map(x=>x.trim()).filter(Boolean);
const toast=msg=>{const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)};
const uniq=a=>[...new Set(a.filter(Boolean))].sort((x,y)=>String(x).localeCompare(String(y)));
const normProductPart=v=>String(v??"").trim().toLocaleLowerCase();
// Product record identity is Vehicle Code + Category + Specialist + Position + Color + Year.
// Vehicle name, brand and vehicle type do not split/merge product variants.
const PRODUCT_VARIANT_FIELDS=["category","specialist","position","color","year"];
const sameProductVariant=(a,b)=>!!normProductPart(a?.code)&&normProductPart(a?.code)===normProductPart(b?.code)&&PRODUCT_VARIANT_FIELDS.every(field=>normProductPart(a?.[field])===normProductPart(b?.[field]));
// Color/year dropdown options are shared across variants with the same Vehicle Code,
// so a user can select a different color/year to create the next variant record.
const sameProduct=(a,b)=>!!normProductPart(a?.code)&&normProductPart(a?.code)===normProductPart(b?.code);
const inventoryIdentity=i=>({
  vehicle_code:normProductPart(i.vehicle_code??i.code),
  category:normProductPart(i.category),
  specialist:normProductPart(i.specialist),
  position:normProductPart(i.position),
  color:normProductPart(i.color),
  year:normProductPart(i.year)
});
const sameInventoryProduct=(a,b)=>{const x=inventoryIdentity(a),y=inventoryIdentity(b);return Object.keys(x).every(k=>x[k]===y[k]);};
function persistOfflineInventory(){if(!db)localStorage.setItem("vp_offline_inventory",JSON.stringify(inventory));}
function showView(v){document.querySelectorAll(".view").forEach(x=>x.classList.add("hidden"));$(v+"-view").classList.remove("hidden");document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===v));$("page-title").textContent=v==="collection"?"Data Collection":"Shop Inventory";$("crumb").textContent=v.toUpperCase().replace("-"," ")}
document.querySelectorAll(".nav-item").forEach(b=>b.onclick=()=>showView(b.dataset.view));
function values(type,category,name,code){
  const out=[];
  // Colours and Years are scoped to one product identity (Vehicle Name + Code),
  // never to a category or to another vehicle with a different name/code pair.
  if(type==="color"||type==="year"){
    if(!normProductPart(name)||!normProductPart(code))return [];
    if(type==="year"){
      const key=normProductPart(name)+"||"+normProductPart(code);
      out.push(...((window.INITIAL_PRODUCT_YEARS||{})[key]||[]));
    }
    parts.filter(p=>sameProduct(p,{name,code}))
      .forEach(p=>out.push(...(type==="color"?splitColors(p.color):[String(p.year||"").trim()].filter(Boolean))));
    customOptions.filter(o=>o.option_type===type&&normProductPart(o.vehicle_name)===normProductPart(name)&&normProductPart(o.vehicle_code)===normProductPart(code))
      .forEach(o=>out.push(o.value));
    return uniq(out);
  }
  parts.forEach(p=>{
    if(type==="category")out.push(p.category);
    else if(type==="brand"||type==="vehicle"){if(!category||p.category===category)out.push(type==="brand"?p.brand:p.vehicle)}
    else if((type==="specialist"||type==="position")&&p.category===category){
      if(type==="position")out.push(...splitPosition(p.position));else out.push(...split(p.specialist));
    }
  });
  customOptions.filter(o=>o.option_type===type&&(type==="category"?true:o.category===category)).forEach(o=>out.push(o.value));
  return uniq(out);
}
function isDefaultOption(type,value,category,name,code){
  return parts.some(p=>{
    if(type==="category")return String(p.category||"").trim()===value;
    if(type==="brand"||type==="vehicle")return p.category===category&&String(p[type]||"").trim()===value;
    if(type==="specialist")return p.category===category&&split(p.specialist).includes(value);
    if(type==="position")return p.category===category&&splitPosition(p.position).includes(value);
    if(type==="color"||type==="year")return sameProduct(p,{name,code})&&(type==="color"?splitColors(p.color):[String(p.year||"").trim()]).includes(value);
    return false;
  });
}
function fill(id,vals,placeholder){const s=$(id),old=s.value;s.innerHTML=`<option value="">${placeholder}</option>`+vals.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");if(vals.includes(old))s.value=old}
function fillBulkUpdate(id,vals,label){
  const s=$(id),old=s.value;
  s.innerHTML=`<option value="">Update ${label} for category…</option><option value="__EMPTY__">- (Clear value)</option>`+
    vals.filter(v=>v!=="-").map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("");
  if([...s.options].some(o=>o.value===old))s.value=old;
}
function refreshPartForm(){
  const cat=$("p-category").value,name=$("p-name").value.trim(),code=$("p-code").value.trim();
  const selected={brand:$("p-brand").value,vehicle:$("p-vehicle").value,specialist:$("p-specialist").value,position:$("p-position").value,color:$("p-color").value,year:$("p-year").value};
  fill("p-category",values("category"),"-");
  if(cat&&[...$("p-category").options].some(o=>o.value===cat))$("p-category").value=cat;
  const activeCategory=$("p-category").value,has=!!activeCategory;
  fill("p-brand",values("brand",activeCategory),"-");
  fill("p-vehicle",values("vehicle",activeCategory),"-");
  ["specialist-field","position-field"].forEach(id=>$(id).classList.toggle("hidden",!has));
  fill("p-specialist",values("specialist",activeCategory),"-");
  fill("p-position",values("position",activeCategory),"-");
  fill("p-color",values("color",activeCategory,name,code),"-");
  fill("p-year",values("year",activeCategory,name,code),"-");
  for(const [key,id] of [["brand","p-brand"],["vehicle","p-vehicle"],["specialist","p-specialist"],["position","p-position"],["color","p-color"],["year","p-year"]])if(selected[key]&&[...$(id).options].some(o=>o.value===selected[key]))$(id).value=selected[key];
}
["p-name","p-code"].forEach(id=>$(id).addEventListener("input",()=>{
  // A changed product identity must not retain a Year selected for the previous product.
  $("p-year").value="";
  refreshPartForm();
}));
$("p-category").addEventListener("change",()=>{
  // Changing category changes the available values, not the dropdown's ability to show all siblings.
  ["p-specialist","p-position","p-color","p-year"].forEach(id=>$(id).value="");
  refreshPartForm();
});
function refreshFilters(){let brands=uniq([...parts.map(p=>p.brand),...customOptions.filter(o=>o.option_type==="brand").map(o=>o.value)]),cats=uniq([...parts.map(p=>p.category),...customOptions.filter(o=>o.option_type==="category").map(o=>o.value)]);["filter-brand","inv-filter-brand"].forEach(id=>{let old=$(id).value;fill(id,brands,"All brands");$(id).value=old});["filter-category","inv-filter-category"].forEach(id=>{let old=$(id).value;fill(id,cats,"All categories");$(id).value=old});fillBulkUpdate("filter-specialist",values("specialist",$("filter-category").value),"Specialist");fillBulkUpdate("filter-position",values("position",$("filter-category").value),"Position");$("stat-parts").textContent=parts.length.toLocaleString();$("stat-categories").textContent=cats.length}
function filteredParts(){let q=$("collection-search").value.toLowerCase(),b=$("filter-brand").value,c=$("filter-category").value,sp=$("filter-specialist").value,pos=$("filter-position").value;return parts.filter(p=>(!q||String(p.name||"").toLowerCase().includes(q)||String(p.code||"").toLowerCase().includes(q))&&(!b||p.brand===b)&&(!c||p.category===c)&&(!sp||split(p.specialist).includes(sp))&&(!pos||splitPosition(p.position).includes(pos)))}
function colorSelect(p){
  const colors=values("color",p.category,p.name,p.code);
  // Selection is temporary for the Add Inventory action; never writes to Data Collection.
  const stored=String(p.color||"").includes(",")?"":String(p.color||"").trim();
  const current=Object.prototype.hasOwnProperty.call(inventorySelections[p.id]||{},"color")?inventorySelections[p.id].color:stored;
  if(current&&!colors.includes(current))colors.push(current);
  return `<select class="table-select" data-part-color="${esc(p.id)}"><option value="">-</option>${colors.map(c=>`<option value="${esc(c)}" ${c===current?"selected":""}>${esc(c)}</option>`).join("")}</select>`;
}
function yearSelect(p){
  // Year selection is temporary for inventory; the master Data Collection row is untouched.
  const years=values("year",p.category,p.name,p.code);
  const stored=String(p.year||"").trim();
  const current=Object.prototype.hasOwnProperty.call(inventorySelections[p.id]||{},"year")?inventorySelections[p.id].year:stored;
  if(current&&!years.includes(current))years.push(current);
  return `<select class="table-select" data-part-year="${esc(p.id)}"><option value="">-</option>${years.map(y=>`<option value="${esc(y)}" ${y===current?"selected":""}>${esc(y)}</option>`).join("")}</select>`;
}
function updateInventorySelection(id,field,value){
  inventorySelections[id]={...(inventorySelections[id]||{}),[field]:value};
}
function renderParts(){refreshFilters();let rows=filteredParts(),pages=Math.max(1,Math.ceil(rows.length/pageSize));page=Math.min(page,pages);let shown=rows.slice((page-1)*pageSize,page*pageSize);$("parts-body").innerHTML=shown.length?shown.map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(p.code)}</td><td>${esc(p.brand)}</td><td>${esc(p.vehicle)}</td><td>${esc(p.category)}</td><td>${esc(p.specialist||"-")}</td><td>${esc(p.position||"-")}</td><td>${colorSelect(p)}</td><td>${yearSelect(p)}</td><td><span class="tag ${p.status==="Brand New"?"new":"recon"}">${esc(p.status||"Recondition")}</span></td><td><div class="row-actions"><button class="mini-btn" data-edit="${p.id}">Edit</button><button class="mini-btn blue" data-add="${p.id}">＋ Inventory</button><button class="mini-btn danger" data-deletepart="${p.id}">Delete</button></div></td></tr>`).join(""):'<tr><td colspan="11" class="empty">No matching rows found.</td></tr>';$ ("collection-count").textContent=`${rows.length.toLocaleString()} rows`;$ ("page-label").textContent=`${page} / ${pages}`;$ ("prev-page").disabled=page<=1;$ ("next-page").disabled=page>=pages;document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>editPart(b.dataset.edit));document.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>openInventory(b.dataset.add));document.querySelectorAll("[data-deletepart]").forEach(b=>b.onclick=()=>deletePart(b.dataset.deletepart));document.querySelectorAll("[data-part-color]").forEach(sel=>sel.onchange=()=>updateInventorySelection(sel.dataset.partColor,"color",sel.value));document.querySelectorAll("[data-part-year]").forEach(sel=>sel.onchange=()=>updateInventorySelection(sel.dataset.partYear,"year",sel.value))}
function renderInventory(){
  const q=$("inventory-search").value.toLowerCase(),b=$("inv-filter-brand").value,c=$("inv-filter-category").value,s=$("inv-filter-status").value;
  const rows=inventory.filter(i=>(!q||String(i.vehicle_name||i.name||"").toLowerCase().includes(q)||String(i.vehicle_code||i.code||"").toLowerCase().includes(q))&&(!b||i.brand===b)&&(!c||i.category===c)&&(!s||i.status===s));
  $("inventory-body").innerHTML=rows.length?rows.map(i=>`<tr><td>${esc(i.vehicle_name||i.name||"")}</td><td>${esc(i.vehicle_code||i.code||"")}</td><td>${esc(i.brand||"")}</td><td>${esc(i.vehicle||"")}</td><td>${esc(i.category||"")}</td><td>${esc(i.specialist||"-")}</td><td>${esc(i.position||"-")}</td><td>${esc(String(i.color||"").trim()||"-")}</td><td>${esc(i.year||"-")}</td><td><span class="tag ${(i.status||"Recondition")==="Brand New"?"new":"recon"}">${esc(i.status||"Recondition")}</span></td><td><input class="inv-inline" type="number" min="0" step="0.01" data-inv-price="${i.id}" value="${esc(i.price??"")}" placeholder="Price"></td><td><div class="quantity-control"><button data-q="${i.id}" data-d="-1">−</button><b>${i.quantity}</b><button data-q="${i.id}" data-d="1">＋</button></div></td><td><input class="inv-inline" data-inv-note="${i.id}" value="${esc(i.note||"")}" placeholder="Notes"></td><td><div class="row-actions"><button class="mini-btn" data-editinv="${i.id}">Edit</button><button class="mini-btn danger" data-deleteinv="${i.id}">Delete</button></div></td></tr>`).join(""):'<tr><td colspan="14" class="empty">No inventory items match your search.</td></tr>';
  $("inventory-count").textContent=`${rows.length} items`;$("inv-stat-count").textContent=inventory.length;$("inv-stat-qty").textContent=inventory.reduce((a,x)=>a+Number(x.quantity||0),0);$("inv-stat-value").textContent="Rs. "+inventory.reduce((a,x)=>a+Number(x.price||0)*Number(x.quantity||0),0).toLocaleString("en-LK",{maximumFractionDigits:2});$("stat-inventory").textContent=inventory.length;
  document.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>changeQty(b.dataset.q,Number(b.dataset.d)));document.querySelectorAll("[data-editinv]").forEach(b=>b.onclick=()=>editInventory(b.dataset.editinv));document.querySelectorAll("[data-deleteinv]").forEach(b=>b.onclick=()=>deleteInventory(b.dataset.deleteinv));document.querySelectorAll("[data-inv-price]").forEach(x=>x.onchange=()=>patchInventory(x.dataset.invPrice,{price:x.value===""?0:Number(x.value)}));document.querySelectorAll("[data-inv-note]").forEach(x=>x.onchange=()=>patchInventory(x.dataset.invNote,{note:x.value}));
}
function openPart(p){$("part-form").reset();$("part-id").value=p?.id||"";$("part-dialog-title").textContent=p?"Edit vehicle part":"Add vehicle part";["p-name","p-code"].forEach(id=>$(id).disabled=false);$("p-brand").disabled=false;$("p-vehicle").disabled=false;$("p-name").value=p?.name||"";$("p-code").value=p?.code||"";$("p-vehicle").value=p?.vehicle||"Car";refreshPartForm();$("p-brand").value=p?.brand||"";$("p-category").value=p?.category||"";refreshPartForm();
  for(const [id,value] of [["p-specialist",p?.specialist],["p-position",p?.position]]){
    if(value && ![...$(id).options].some(o=>o.value===value)){
      const opt=document.createElement("option");opt.value=value;opt.textContent=value;$(id).appendChild(opt);
    }
    $(id).value=value||"";
  }$("p-color").value=(p?.color&&String(p.color).includes(","))?"":(p?.color||"");$("p-year").value=p?.year||"";$("p-status").value=p?.status||"Recondition";$("master-fields").classList.remove("hidden");
  // Keep Year visible in both Add and Edit modes so each product can manage its own Year list.
  ["category-field","color-field","year-field"].forEach(id=>$(id).classList.remove("hidden"));
  ["specialist-field","position-field"].forEach(id=>$(id).classList.toggle("hidden",!$("p-category").value));
  $("p-category").required=true;$("edit-note").classList.toggle("hidden",!p);$("part-dialog").showModal()}
function editPart(id){let p=parts.find(x=>x.id===id);if(p)openPart(p)}$("add-part-btn").onclick=()=>openPart(null);
$("part-form").onsubmit=async e=>{
  // method="dialog" buttons submit the form too. A Cancel/X submitter must
  // close the dialog without running the save/insert path.
  if(e.submitter?.value==="cancel"){
    e.preventDefault();
    $("part-dialog").close();
    return;
  }
  e.preventDefault();
  const editingId=$("part-id").value;
  const p={
    name:$("p-name").value.trim(),
    code:$("p-code").value.trim(),
    brand:$("p-brand").value,
    vehicle:$("p-vehicle").value,
    category:$("p-category").value,
    specialist:$("p-specialist").value,
    position:$("p-position").value,
    color:$("p-color").value,
    year:$("p-year").value,
    status:$("p-status").value
  };
  if(!p.name)return toast("Vehicle name is required.");
  if(!p.category)return toast("Select a category.");

  // If an identity field changes while editing, preserve the old row and create
  // a new product record. Only an exact match of Code + all five fields is duplicate.
  const original=editingId?parts.find(x=>String(x.id)===String(editingId)):null;
  const identityChanged=!!original&&!sameProductVariant(original,p);
  const createNew=!editingId||identityChanged;
  const duplicate=createNew&&normProductPart(p.code)
    ?parts.find(x=>String(x.id)!==String(editingId)&&sameProductVariant(x,p))
    :null;
  if(duplicate)return toast("This exact Vehicle Code + Category + Specialist + Position + Color + Year record already exists in Data Collection.");

  let r;
  if(db){
    r=createNew
      ?await db.from("vehicle_parts").insert(p).select().single()
      :await db.from("vehicle_parts").update(p).eq("id",editingId).select().single();
    if(r.error){
      if(createNew&&String(r.error.message||"").toLowerCase().includes("duplicate"))return toast("This exact product variant already exists in Data Collection.");
      return toast(r.error.message);
    }
    if(createNew)parts.unshift(r.data);
    else parts=parts.map(x=>String(x.id)===String(editingId)?r.data:x);
  }else{
    if(createNew)parts.unshift({...p,id:crypto.randomUUID()});
    else parts=parts.map(x=>String(x.id)===String(editingId)?{...x,...p}:x);
  }
  $("part-dialog").close();
  renderParts();renderInventory();
  toast(identityChanged?"Variant changed: new product record created.":"Part saved.");
};

async function addOption(type){
  const category=$("p-category").value,name=$("p-name").value.trim(),code=$("p-code").value.trim();
  // Year and Color belong only to this product identity (Vehicle Name + Code).
  if(!["category","color","year"].includes(type)&&!category)return toast("Select a category first.");
  const labels={brand:"Brand",vehicle:"Vehicle type",category:"Category",specialist:"Specialist",position:"Position",color:"Color",year:"Year"};
  let value=window.prompt("New custom "+(labels[type]||type)+" value:");
  if(value===null)return;
  value=value.trim();
  if(!value)return toast("Enter a value before saving.");
  const exists=values(type,category,name,code).some(v=>String(v).trim().toLocaleLowerCase()===value.toLocaleLowerCase());
  if(exists)return toast((type==="year"||type==="color")?"This value already exists for this vehicle.":"This value already exists in the selected category.");
  const item={option_type:type,value,category:type==="category"?null:((type==="color"||type==="year")?null:category),vehicle_name:(type==="color"||type==="year")?name:null,vehicle_code:(type==="color"||type==="year")?code:null};
  if((type==="color"||type==="year")&&(!normProductPart(name)||!normProductPart(code)))return toast("Enter the vehicle name and model code first. This "+type+" will be saved only for "+(code||"this vehicle")+".");
  if(db){
    const {data,error}=await db.from("custom_options").insert(item).select().single();
    if(error)return toast("Could not save custom value: "+error.message);
    customOptions.push(data);
  }else customOptions.push({...item,id:crypto.randomUUID()});
  // Rebuild all dropdowns while retaining the user's other selections.
  if(type==="category")$("p-category").value=value;
  refreshPartForm();refreshFilters();
  const target={brand:"p-brand",vehicle:"p-vehicle",category:"p-category",specialist:"p-specialist",position:"p-position",color:"p-color",year:"p-year"}[type];
  if(target)$(target).value=value;
  renderParts();
  toast((labels[type]||type)+" custom value added.");
}
async function deletePart(id){
  const part=parts.find(x=>String(x.id)===String(id));
  if(!part)return;
  const label=[part.name,part.code,part.category].filter(Boolean).join(" · ");
  if(!confirm(`Delete this Data Collection row?\n\n${label}\n\nAny existing Shop Inventory records will be kept.`))return;
  if(db){
    const {error}=await db.from("vehicle_parts").delete().eq("id",id);
    if(error)return toast("Could not delete Data Collection row: "+error.message);
  }
  parts=parts.filter(x=>String(x.id)!==String(id));
  delete inventorySelections[id];
  renderParts();
  toast("Data Collection row deleted. Existing Shop Inventory records were kept.");
}
document.querySelectorAll("[data-custom]").forEach(b=>b.onclick=()=>addOption(b.dataset.custom));
async function deleteOption(type){
  const category=$("p-category").value,name=$("p-name").value.trim(),code=$("p-code").value.trim(),id=({brand:"p-brand",vehicle:"p-vehicle",category:"p-category",specialist:"p-specialist",position:"p-position",color:"p-color",year:"p-year"})[type],value=$(id).value;
  if(!value)return toast("Select a value to delete.");
  const matches=customOptions.filter(o=>o.option_type===type&&o.value===value&&(type==="category"?true:((type==="color"||type==="year")?(String(o.vehicle_name||"").trim().toLocaleLowerCase()===String(name||"").trim().toLocaleLowerCase()&&String(o.vehicle_code||"").trim().toLocaleLowerCase()===String(code||"").trim().toLocaleLowerCase()):o.category===category)));
  if(isDefaultOption(type,value,category,name,code)||!matches.length)return toast("Default values are protected. Select a custom value to delete it.");
  if(!confirm(`Delete custom ${type} '${value}'?`))return;
  if(db){const {error}=await db.from("custom_options").delete().in("id",matches.map(x=>x.id));if(error)return toast(error.message)}
  customOptions=customOptions.filter(x=>!matches.includes(x));refreshPartForm();refreshFilters();renderParts();renderInventory();toast(type+" deleted.");
}
document.querySelectorAll("[data-delete-option]").forEach(b=>b.onclick=()=>deleteOption(b.dataset.deleteOption));


async function preserveMasterValues(field, targets){
  if(!["specialist","position"].includes(field))return;
  const byCategory=new Map();
  for(const p of targets){
    const cat=String(p.category||"").trim();
    if(!cat)continue;
    const raw=String(p[field]||"");
    const vals=field==="position"?splitPosition(raw):split(raw);
    if(!byCategory.has(cat))byCategory.set(cat,new Set());
    vals.forEach(v=>byCategory.get(cat).add(v));
  }
  for(const [category, vals] of byCategory){
    for(const value of vals){
      const exists=customOptions.some(o=>o.option_type===field&&o.category===category&&
        String(o.value||"").trim().toLocaleLowerCase()===value.toLocaleLowerCase());
      if(exists)continue;
      const item={option_type:field,value,category,vehicle_name:null,vehicle_code:null};
      if(db){
        const {data,error}=await db.from("custom_options").insert(item).select().single();
        if(error){
          // A concurrent save may have created the same scoped option; tolerate only duplicates.
          if(error.code==="23505")continue;
          throw new Error("Could not preserve "+field+" dropdown option '"+value+"': "+error.message);
        }
        customOptions.push(data);
      }else{
        customOptions.push({...item,id:crypto.randomUUID()});
      }
    }
  }
}

async function bulkUpdate(field,rawValue){
  if(!rawValue)return;
  const value=rawValue==="__EMPTY__"?"":rawValue;
  const cat=$("filter-category").value;
  const targets=cat?parts.filter(p=>p.category===cat):parts;
  const scope=cat?`all products in ${cat}`:"ALL products";
  if(!targets.length){toast("No products to update.");return}
  if(!confirm(`Set ${field} to ${value===""?"-":value} for ${targets.length} ${scope}?`)){
    $("filter-specialist").value="";$("filter-position").value="";return;
  }
  try{
    // Keep all previous Specialist/Position choices in the category master list
    // before applying a bulk value to product records.
    await preserveMasterValues(field,targets);
  }catch(err){
    toast(err.message||String(err));
    $("filter-specialist").value="";$("filter-position").value="";
    return;
  }
  if(db){
    let query=db.from("vehicle_parts").update({[field]:value});
    if(cat)query=query.eq("category",cat);
    const {error}=await query;
    if(error){toast(error.message);$("filter-specialist").value="";$("filter-position").value="";return}
  }
  const ids=new Set(targets.map(p=>String(p.id)));
  parts=parts.map(p=>ids.has(String(p.id))?{...p,[field]:value}:p);
  $("filter-specialist").value="";$("filter-position").value="";
  refreshFilters();
  renderParts();renderInventory();
  toast(`Updated ${targets.length} products: ${field} = ${value||"-"}. Previous dropdown options were kept.`);
}
$("filter-specialist").onchange=()=>bulkUpdate("specialist",$("filter-specialist").value);
$("filter-position").onchange=()=>bulkUpdate("position",$("filter-position").value);

function openInventory(id){
  let p=parts.find(x=>String(x.id)===String(id));if(!p)return;
  $("inventory-form").reset();$("inv-part-id").value=id;
  $("inventory-item-title").textContent=[p.name,p.code].filter(Boolean).join(" · ");
  const selected=inventorySelections[id]||{};
  const selectedColor=Object.prototype.hasOwnProperty.call(selected,"color")?selected.color:(String(p.color||"").match(/[,;]/)?"":String(p.color||"").trim());
  const selectedYear=Object.prototype.hasOwnProperty.call(selected,"year")?selected.year:(p.year||"");
  const details=[["Category",p.category],["Specialist",p.specialist],["Position",p.position],["Color",selectedColor],["Year",selectedYear]];
  $("inventory-detail-grid").innerHTML=details.map(([label,value])=>`<div class="inventory-detail"><small>${esc(label)}</small><b>${esc(String(value||"").trim()||"-")}</b></div>`).join("");
  $("inv-quantity").value=1;$("inv-price").required=false;$("inventory-dialog").showModal();
}
$("qty-minus").onclick=()=>$("inv-quantity").value=Math.max(0,Number($("inv-quantity").value||0)-1);$("qty-plus").onclick=()=>$("inv-quantity").value=Number($("inv-quantity").value||0)+1;
$("inventory-form").onsubmit=async e=>{
  e.preventDefault();
  const partId=$("inv-part-id").value,p=parts.find(x=>String(x.id)===String(partId));
  if(!p)return toast("Selected Data Collection record was not found.");
  const price=$("inv-price").value===""?null:Number($("inv-price").value),quantity=Number($("inv-quantity").value),note=$("inv-note").value.trim();
  if(!Number.isFinite(quantity)||quantity<0)return toast("Enter a valid quantity.");
  const selected=inventorySelections[partId]||{};
  const selectedColor=Object.prototype.hasOwnProperty.call(selected,"color")?selected.color:(String(p.color||"").match(/[,;]/)?"":String(p.color||"").trim());
  const selectedYear=Object.prototype.hasOwnProperty.call(selected,"year")?selected.year:(p.year||"");
  const product={part_id:partId,vehicle_name:p.name||"",vehicle_code:p.code||"",brand:p.brand||"",vehicle:p.vehicle||"",category:p.category||"",specialist:p.specialist||"",position:p.position||"",color:selectedColor,year:selectedYear,status:p.status||"Recondition",price:price??0,quantity,note};
  const existing=inventory.find(i=>sameInventoryProduct(i,product));
  if(db){
    const {data,error}=await db.rpc("add_shop_inventory_stock",{
      p_part_id:partId,p_vehicle_name:product.vehicle_name,p_vehicle_code:product.vehicle_code,p_brand:product.brand,p_vehicle:product.vehicle,
      p_category:product.category,p_specialist:product.specialist,p_position:product.position,p_color:product.color,p_year:product.year,p_status:product.status,
      p_price:price,p_quantity:quantity,p_note:note
    });
    if(error)return toast("Inventory save failed. Run the supplied Supabase migration first. "+error.message);
    const saved=Array.isArray(data)?data[0]:data;
    if(!saved)return toast("Supabase did not return the saved inventory record.");
    const ix=inventory.findIndex(i=>String(i.id)===String(saved.id));
    if(ix>=0)inventory[ix]=saved;else inventory.unshift(saved);
  }else if(existing){
    existing.quantity=Number(existing.quantity||0)+quantity;
    if(price!==null)existing.price=price;
    if(note)existing.note=note;
    persistOfflineInventory();
  }else{
    inventory.unshift({...product,id:crypto.randomUUID(),created_at:new Date().toISOString()});
    persistOfflineInventory();
  }
  $("inventory-dialog").close();renderInventory();toast(existing?"Matching inventory quantity increased.":"New independent inventory variant added.");
};
async function patchInventory(id,patch){let i=inventory.find(x=>x.id===id);if(!i)return;if(db){let {data,error}=await db.from("shop_inventory").update(patch).eq("id",id).select().single();if(error)return toast(error.message);Object.assign(i,data)}else{Object.assign(i,patch);persistOfflineInventory()}renderInventory()}
async function deleteInventory(id){
  const item=inventory.find(x=>String(x.id)===String(id));if(!item)return;
  const p=parts.find(x=>String(x.id)===String(item.part_id))||{};
  const label=[p.name,p.code,p.category,p.specialist,p.position,p.color,p.year].filter(Boolean).join(" · ");
  if(!confirm(`Delete this Shop Inventory record?\n\n${label}\n\nOnly the Shop Inventory record will be deleted. Data Collection will remain unchanged.`))return;
  if(db){const {error}=await db.from("shop_inventory").delete().eq("id",id);if(error)return toast(error.message)}
  inventory=inventory.filter(x=>String(x.id)!==String(id));persistOfflineInventory();renderInventory();toast("Shop Inventory record deleted. Data Collection was not changed.");
}
async function changeQty(id,delta){let i=inventory.find(x=>x.id===id);if(i)await patchInventory(id,{quantity:Math.max(0,Number(i.quantity)+delta)})}
function editInventory(id){let i=inventory.find(x=>x.id===id);if(!i)return;let price=prompt("Price (Rs.) — leave blank for no price",i.price??""),note=prompt("Note",i.note||"");if(price===null||note===null)return;patchInventory(id,{price:price.trim()===""?0:Number(price),note})}
async function connect(){
  const cfg=window.SUPABASE_CONFIG||{};
  const url=String(cfg.url||"").trim(), key=String(cfg.anonKey||"").trim();
  if(!url||!key||url.includes("YOUR_PROJECT")||key.includes("YOUR_SUPABASE")){
    setConnectionStatus(false,"Set your Supabase URL and anon key in supabase-config.js");
    return;
  }
  try{
    if(typeof createClient!=="function")throw new Error("Supabase JavaScript library did not load. Check internet/CDN access and reload.");
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url))throw new Error("Supabase URL format is invalid. Check the Project URL in supabase-config.js.");
    const client=createClient(url,key);
    const {error}=await client.from("vehicle_parts").select("id",{head:true,count:"exact"});
    if(error)throw error;
    db=client;
    setConnectionStatus(true,"Supabase connected");
    await loadData();
    toast("Supabase connected.");
  }catch(e){
    db=null;
    // Supabase PostgREST errors expose useful fields (status/code/message/details/hint).
    // Convert them to readable text instead of showing "[object Object]".
    const fields = ["status","code","message","details","hint"];
    const parts = fields
      .map(k => e && e[k] !== undefined && e[k] !== null && String(e[k]).trim() ? `${k}: ${String(e[k])}` : "")
      .filter(Boolean);
    const detail = parts.length ? parts.join(" | ") : (e?.message || String(e));
    console.error("Supabase connection failed (expanded):", {
      status: e?.status ?? null,
      code: e?.code ?? null,
      message: e?.message ?? null,
      details: e?.details ?? null,
      hint: e?.hint ?? null,
      raw: e
    });
    let guidance = "";
    if (Number(e?.status) === 401 || /invalid api key|invalid jwt|jwt/i.test(detail)) {
      guidance = " Check that this Publishable Key belongs to the same Supabase project URL and was copied completely.";
    } else if (Number(e?.status) === 404 || /does not exist|not found/i.test(detail)) {
      guidance = " Check that supabase-schema.sql has been run in this project.";
    } else if (Number(e?.status) === 403 || /permission denied|row-level security|not allowed/i.test(detail)) {
      guidance = " Check the table grants and Row Level Security policies in Supabase.";
    }
    setConnectionStatus(false,"Connection failed: "+detail+guidance);
    toast("Connection failed: "+detail);
  }
}
function setConnectionStatus(connected,message){
  const label=$("connection-label"),dot=label?.previousElementSibling,status=$("sync-status");
  if(label)label.textContent=connected?"Supabase connected":"Not connected";
  if(dot)dot.style.background=connected?"#36b879":"";
  if(status){status.textContent=connected?"● Supabase connected":"● Offline mode";status.style.color=connected?"#23844d":"";}
  if(message)console.info("Database:",message);
}
async function syncBundledMasterData(){
  if(!db)return false;
  const master=Array.isArray(window.INITIAL_PARTS)?window.INITIAL_PARTS:[];
  if(!master.length)return true;

  // The master Excel rows are bundled locally. Keep them and copy them into
  // Supabase by stable source_key, so an empty database does not replace the UI
  // with an empty list and retries never create duplicate master rows.
  const {count,error:countError}=await db.from("vehicle_parts")
    .select("id",{count:"exact",head:true})
    .not("source_key","is",null);
  if(countError){
    console.error("Master-data sync check failed:",countError);
    toast("Database setup incomplete: run supabase-master-data-restore.sql in Supabase SQL Editor.");
    return false;
  }
  if(Number(count||0)>=master.length)return true;

  toast("Restoring bundled Excel master data to Supabase…");
  const batchSize=500;
  for(let start=0;start<master.length;start+=batchSize){
    const batch=master.slice(start,start+batchSize).map((row,index)=>{
      const {id,...record}=row;
      return {
        ...record,
        category: String(record.category||"").trim() || null,
        source_key: String(row.id||`excel-${start+index+1}`),
        source_order: start+index
      };
    });
    const {error}=await db.from("vehicle_parts").upsert(batch,{
      onConflict:"source_key",
      ignoreDuplicates:true
    });
    if(error){
      console.error("Master-data restore failed at row",start+1,error);
      toast(`Master-data restore stopped near row ${start+1}: ${error.message}. Run the restore SQL and reload.`);
      return false;
    }
  }
  toast(`Restored ${master.length.toLocaleString()} Excel master rows to Supabase.`);
  return true;
}
async function loadData(){
  if(!db)return;
  const restored=await syncBundledMasterData();
  if(!restored){
    // Keep the complete bundled Excel dataset visible if database migration or
    // upload is not complete; never replace it with an empty database response.
    renderParts();renderInventory();
    return;
  }
  let [a,b,c]=await Promise.all([
    db.from("vehicle_parts").select("*")
      .order("source_order",{ascending:true,nullsFirst:false})
      .order("created_at",{ascending:false}).limit(50000),
    db.from("shop_inventory").select("*").order("created_at",{ascending:false}),
    db.from("custom_options").select("*")
  ]);
  const error=a.error||b.error||c.error;
  if(error){
    toast("Database load failed: "+error.message);
    console.error("Supabase load error:",error);
    renderParts();renderInventory();
    return;
  }
  // A successful but empty response must not erase the bundled master data.
  if(Array.isArray(a.data)&&a.data.length)parts=a.data;
  else if(!parts.length)parts=Array.isArray(window.INITIAL_PARTS)?window.INITIAL_PARTS:[];
  inventory=b.data||[];customOptions=c.data||[];
  localStorage.setItem("vp_offline_inventory",JSON.stringify(inventory));
  page=1;renderParts();renderInventory();
}
["collection-search","filter-brand","filter-specialist","filter-position"].forEach(id=>$(id).addEventListener("input",()=>{page=1;renderParts()}));$("filter-category").addEventListener("change",()=>{fillBulkUpdate("filter-specialist",values("specialist",$("filter-category").value),"Specialist");fillBulkUpdate("filter-position",values("position",$("filter-category").value),"Position");page=1;renderParts()});["inventory-search","inv-filter-brand","inv-filter-category","inv-filter-status"].forEach(id=>$(id).addEventListener("input",renderInventory));
$("bulk-status").onchange=async()=>{let status=$("bulk-status").value;if(!status)return;if(!confirm(`Set ALL ${parts.length} products to ${status}?`)){ $("bulk-status").value="";return; }if(db){let {error}=await db.from("vehicle_parts").update({status}).not("id","is",null);if(error){toast(error.message);return}}parts=parts.map(p=>({...p,status}));renderParts();renderInventory();toast("All products updated to "+status)};
$("clear-filters").onclick=()=>{["collection-search","filter-brand","filter-category","filter-specialist","filter-position"].forEach(id=>$(id).value="");$("bulk-status").value="";fillBulkUpdate("filter-specialist",values("specialist",""),"Specialist");fillBulkUpdate("filter-position",values("position",""),"Position");page=1;renderParts()};$("prev-page").onclick=()=>{page=Math.max(1,page-1);renderParts()};$("next-page").onclick=()=>{page++;renderParts()};
$("export-inventory").onclick=()=>{let rows=inventory.map(i=>({"Vehicle name":i.vehicle_name||i.name||"",Code:i.vehicle_code||i.code||"",Brand:i.brand||"","Vehicle type":i.vehicle||"",Category:i.category||"",Specialist:i.specialist||"",Position:i.position||"",Color:i.color||"",Year:i.year||"",Status:i.status||"Recondition",Price:i.price,Quantity:i.quantity,Notes:i.note||""}));if(!rows.length)return toast("No inventory data to export.");let ws=XLSX.utils.json_to_sheet(rows),wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Shop Inventory");XLSX.writeFile(wb,"Shop_Inventory.xlsx")};
(function init(){
  try{const cached=JSON.parse(localStorage.getItem("vp_offline_inventory")||"[]");if(Array.isArray(cached))inventory=cached.map(i=>{if(i.vehicle_code!==undefined)return i;const p=parts.find(x=>String(x.id)===String(i.part_id))||{};return {...i,vehicle_name:p.name||"",vehicle_code:p.code||"",brand:p.brand||"",vehicle:p.vehicle||"Car",category:p.category||"",specialist:p.specialist||"",position:p.position||"",color:(String(p.color||"").match(/[,;]/)?"":String(p.color||"").trim()),year:p.year||"",status:p.status||"Recondition"}})}catch{}
  renderParts();renderInventory();connect();
})();
