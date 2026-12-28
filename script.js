/* =========================================================
   GAUGE DRAWING — semicircular dial, 180° sweep
   Angle convention: -180 (left) ... 0 (right), mapped over min..max
========================================================= */
const CX = 160, CY = 170, R = 120;

function polarToXY(angleDeg, radius){
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: CX + radius * Math.cos(rad),
    y: CY + radius * Math.sin(rad)
  };
}

function describeArc(startAngle, endAngle, radius){
  const start = polarToXY(startAngle, radius);
  const end = polarToXY(endAngle, radius);
  const largeArc = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function valueToAngle(value, min, max){
  const clamped = Math.min(Math.max(value, min), max);
  const t = (clamped - min) / (max - min);
  return -180 + t * 180;
}

function svgEl(tag, attrs){
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

function buildGauge(svg, { min, max, zones, ticks, labels }){
  svg.innerHTML = '';

  // base track
  svg.appendChild(svgEl('path', {
    d: describeArc(-180, 0, R),
    class: 'dial-track'
  }));

  // colored zones
  zones.forEach(z => {
    const a1 = valueToAngle(z.from, min, max);
    const a2 = valueToAngle(z.to, min, max);
    const path = svgEl('path', {
      d: describeArc(a1, a2, R),
      class: 'dial-zone'
    });
    path.style.stroke = z.color;
    svg.appendChild(path);
  });

  // ticks
  ticks.forEach(tv => {
    const angle = valueToAngle(tv, min, max);
    const outer = polarToXY(angle, R + 9);
    const inner = polarToXY(angle, R - 9);
    svg.appendChild(svgEl('line', {
      x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y,
      class: 'dial-tick'
    }));
  });

  // end labels
  labels.forEach(l => {
    const angle = valueToAngle(l.value, min, max);
    const pos = polarToXY(angle, R + 24);
    const text = svgEl('text', {
      x: pos.x, y: pos.y + 4,
      class: 'dial-label'
    });
    text.textContent = l.text;
    svg.appendChild(text);
  });

  // needle (start pointing at min)
  const needleTip = polarToXY(-180, R - 14);
  const needle = svgEl('line', {
    x1: CX, y1: CY, x2: needleTip.x, y2: needleTip.y,
    class: 'dial-needle',
    id: svg.id + '-needle'
  });
  svg.appendChild(needle);

  // hub
  svg.appendChild(svgEl('circle', { cx: CX, cy: CY, r: 7, class: 'dial-hub' }));

  return { min, max };
}

function setNeedle(svg, value, min, max){
  const needle = svg.querySelector('.dial-needle');
  if (!needle) return;
  const targetAngle = valueToAngle(value, min, max);
  const restAngle = -180; // visual rest position baked into initial geometry
  const rotation = targetAngle - restAngle;
  needle.style.transform = `rotate(${rotation}deg)`;
}

/* =========================================================
   BMI GAUGE CONFIG  (range 14 - 40)
========================================================= */
const bmiGaugeSvg = document.getElementById('gaugeBMI');
const BMI_MIN = 14, BMI_MAX = 40;

buildGauge(bmiGaugeSvg, {
  min: BMI_MIN, max: BMI_MAX,
  zones: [
    { from: 14, to: 18.5, color: 'var(--zone-under)' },
    { from: 18.5, to: 25, color: 'var(--zone-ok)' },
    { from: 25, to: 30, color: 'var(--zone-over)' },
    { from: 30, to: 40, color: 'var(--zone-obese)' },
  ],
  ticks: [14, 18.5, 25, 30, 35, 40],
  labels: [{ value: 14, text: '14' }, { value: 40, text: '40' }]
});

/* =========================================================
   BMR GAUGE CONFIG (range 900 - 2600 kcal, basal only)
========================================================= */
const bmrGaugeSvg = document.getElementById('gaugeBMR');
const BMR_MIN = 900, BMR_MAX = 2600;

buildGauge(bmrGaugeSvg, {
  min: BMR_MIN, max: BMR_MAX,
  zones: [
    { from: 900, to: 1300, color: 'var(--zone-under)' },
    { from: 1300, to: 1800, color: 'var(--zone-ok)' },
    { from: 1800, to: 2200, color: 'var(--zone-over)' },
    { from: 2200, to: 2600, color: 'var(--zone-obese)' },
  ],
  ticks: [900, 1300, 1800, 2200, 2600],
  labels: [{ value: 900, text: '900' }, { value: 2600, text: '2600' }]
});

/* =========================================================
   FACE SWITCH (flip mechanics)
========================================================= */
const room = document.querySelector('.room');
const faceSwitch = document.getElementById('faceSwitch');

faceSwitch.addEventListener('click', () => {
  const current = room.getAttribute('data-face');
  room.setAttribute('data-face', current === 'bmi' ? 'bmr' : 'bmi');
});

/* =========================================================
   BMI LOGIC
========================================================= */
const bmiForm = document.getElementById('bmiForm');
const bmiError = document.getElementById('bmiError');
const bmiValueEl = document.getElementById('bmiValue');
const bmiTagEl = document.getElementById('bmiTag');
const unitBtns = bmiForm.querySelectorAll('.unit-btn');
const metricFields = bmiForm.querySelector('.metric-fields');
const imperialFields = bmiForm.querySelector('.imperial-fields');

let bmiUnits = 'metric';

unitBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    unitBtns.forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    bmiUnits = btn.dataset.units;
    metricFields.hidden = bmiUnits !== 'metric';
    imperialFields.hidden = bmiUnits !== 'imperial';
    computeBMI();
  });
});

function getZoneInfo(bmi){
  if (bmi < 18.5) return { tag: 'underweight', zone: 'under' };
  if (bmi < 25) return { tag: 'within range', zone: 'ok' };
  if (bmi < 30) return { tag: 'overweight', zone: 'over' };
  return { tag: 'high range', zone: 'obese' };
}

function computeBMI(){
  let heightM, weightKg;

  if (bmiUnits === 'metric'){
    const cm = parseFloat(document.getElementById('bmiHeightCm').value);
    const kg = parseFloat(document.getElementById('bmiWeightKg').value);
    if (!cm || !kg){ resetBMI(); return; }
    heightM = cm / 100;
    weightKg = kg;
  } else {
    const ft = parseFloat(document.getElementById('bmiHeightFt').value);
    const inch = parseFloat(document.getElementById('bmiHeightIn').value) || 0;
    const lb = parseFloat(document.getElementById('bmiWeightLb').value);
    if (!ft || !lb){ resetBMI(); return; }
    const totalInches = ft * 12 + inch;
    heightM = totalInches * 0.0254;
    weightKg = lb * 0.453592;
  }

  if (heightM <= 0 || weightKg <= 0){
    bmiError.textContent = 'Height and weight must be greater than zero.';
    return;
  }
  bmiError.textContent = '';

  const bmi = weightKg / (heightM * heightM);
  const { tag, zone } = getZoneInfo(bmi);

  bmiValueEl.textContent = bmi.toFixed(1);
  bmiTagEl.textContent = tag;
  bmiTagEl.classList.add('is-set');

  setNeedle(bmiGaugeSvg, bmi, BMI_MIN, BMI_MAX);

  document.querySelectorAll('.scale-key .key-item').forEach(k => {
    k.classList.toggle('is-active', k.dataset.zone === zone);
  });
}

function resetBMI(){
  bmiValueEl.textContent = '—';
  bmiTagEl.textContent = 'awaiting input';
  bmiTagEl.classList.remove('is-set');
  setNeedle(bmiGaugeSvg, BMI_MIN, BMI_MIN, BMI_MAX);
  document.querySelectorAll('.scale-key .key-item').forEach(k => k.classList.remove('is-active'));
}

['bmiHeightCm','bmiWeightKg','bmiHeightFt','bmiHeightIn','bmiWeightLb'].forEach(id => {
  document.getElementById(id).addEventListener('input', computeBMI);
});

/* =========================================================
   BMR LOGIC  (Mifflin-St Jeor)
========================================================= */
const bmrForm = document.getElementById('bmrForm');
const bmrError = document.getElementById('bmrError');
const bmrValueEl = document.getElementById('bmrValue');
const bmrTagEl = document.getElementById('bmrTag');
const tdeeValueEl = document.getElementById('tdeeValue');
const sexBtns = bmrForm.querySelectorAll('.sex-btn');

let bmrSex = 'female';

sexBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    sexBtns.forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    bmrSex = btn.dataset.sex;
    computeBMR();
  });
});

function bmrTagFor(value){
  if (value < 1300) return 'low burn';
  if (value < 1800) return 'steady burn';
  if (value < 2200) return 'strong burn';
  return 'high burn';
}

function computeBMR(){
  const age = parseFloat(document.getElementById('bmrAge').value);
  const height = parseFloat(document.getElementById('bmrHeight').value);
  const weight = parseFloat(document.getElementById('bmrWeight').value);
  const activity = parseFloat(document.getElementById('bmrActivity').value);

  if (!age || !height || !weight){
    resetBMR();
    return;
  }
  if (age <= 0 || height <= 0 || weight <= 0){
    bmrError.textContent = 'Age, height and weight must be greater than zero.';
    return;
  }
  bmrError.textContent = '';

  const sexOffset = bmrSex === 'male' ? 5 : -161;
  const bmr = 10 * weight + 6.25 * height - 5 * age + sexOffset;
  const tdee = bmr * activity;

  bmrValueEl.textContent = Math.round(bmr);
  bmrTagEl.textContent = bmrTagFor(bmr);
  bmrTagEl.classList.add('is-set');
  tdeeValueEl.textContent = `${Math.round(tdee)} kcal/day`;

  setNeedle(bmrGaugeSvg, bmr, BMR_MIN, BMR_MAX);
}

function resetBMR(){
  bmrValueEl.textContent = '—';
  bmrTagEl.textContent = 'awaiting input';
  bmrTagEl.classList.remove('is-set');
  tdeeValueEl.textContent = '—';
  setNeedle(bmrGaugeSvg, BMR_MIN, BMR_MIN, BMR_MAX);
}

['bmrAge','bmrHeight','bmrWeight','bmrActivity'].forEach(id => {
  document.getElementById(id).addEventListener('input', computeBMR);
});
document.getElementById('bmrActivity').addEventListener('change', computeBMR);

/* init needles at rest */
resetBMI();
resetBMR();
