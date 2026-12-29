/* NOMA · comportamiento del sitio
   Para cambiar el número de WhatsApp o usar un formulario de Google, edita CONFIG. */
const CONFIG = {
  // Número en formato internacional, sin "+" ni espacios (52 = México).
  whatsapp: "523317514354",
  // Si NOMA prefiere recibir las solicitudes en Google Forms, pega aquí el enlace
  // del formulario (https://docs.google.com/forms/...). Vacío = solo WhatsApp.
  formularioGoogle: ""
};

(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // Modo revisión: agrega ?revisar a la dirección para ver lo que falta confirmar.
  if (new URLSearchParams(location.search).has("revisar")) document.body.classList.add("revisar");

  const anio = $("#anio");
  if (anio) anio.textContent = new Date().getFullYear();

  // Menú en celular
  const boton = $(".boton-menu"), menu = $("#menu");
  if (boton && menu) {
    const cerrar = () => { menu.classList.remove("abierto"); boton.setAttribute("aria-expanded", "false"); boton.setAttribute("aria-label", "Abrir el menú"); };
    boton.addEventListener("click", () => {
      const abierto = menu.classList.toggle("abierto");
      boton.setAttribute("aria-expanded", String(abierto));
      boton.setAttribute("aria-label", abierto ? "Cerrar el menú" : "Abrir el menú");
    });
    $$("a", menu).forEach(a => a.addEventListener("click", cerrar));
    document.addEventListener("keydown", e => { if (e.key === "Escape") cerrar(); });
  }

  // Sección activa en el menú
  const enlaces = $$("#menu a");
  const secciones = enlaces.map(a => $(a.getAttribute("href"))).filter(Boolean);
  if ("IntersectionObserver" in window) {
    const obs = new IntersectionObserver(entradas => {
      entradas.forEach(en => {
        if (en.isIntersecting) enlaces.forEach(a => a.setAttribute("aria-current", String(a.getAttribute("href") === "#" + en.target.id)));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    secciones.forEach(s => obs.observe(s));
  }

  // Enlaces de WhatsApp (si no hay número, quedan como llamada)
  const wa = texto => "https://wa.me/" + CONFIG.whatsapp + "?text=" + encodeURIComponent(texto);
  if (CONFIG.whatsapp) $$("[data-whatsapp]").forEach(a => { a.href = wa(a.dataset.whatsapp); a.target = "_blank"; a.rel = "noopener"; });

  // Formulario de diagnóstico
  const form = $("#form-diagnostico");
  if (!form) return;
  const grado = $("#f-grado"), fecha = $("#f-fecha"), error = $("#f-error");
  const grados = {
    Primaria: ["1.º de primaria", "2.º de primaria", "3.º de primaria", "4.º de primaria", "5.º de primaria", "6.º de primaria"],
    Secundaria: ["1.º de secundaria", "2.º de secundaria", "3.º de secundaria"],
    Preparatoria: ["1.er semestre", "2.º semestre", "3.er semestre", "4.º semestre", "5.º semestre", "6.º semestre"]
  };
  $$('input[name="nivel"]', form).forEach(r => r.addEventListener("change", () => {
    grado.innerHTML = '<option value="">Elige el grado</option>' + grados[r.value].map(g => `<option>${g}</option>`).join("");
    grado.disabled = false;
  }));

  // Fecha mínima: mañana
  const manana = new Date(); manana.setDate(manana.getDate() + 1);
  const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  fecha.min = iso(manana);

  if (CONFIG.formularioGoogle) {
    $("#f-alterno").innerHTML = '¿Prefieres no usar WhatsApp? <a href="' + CONFIG.formularioGoogle + '" target="_blank" rel="noopener">Llena el formulario aquí</a>.';
  }

  const fechaLarga = v => {
    const [a, m, d] = v.split("-").map(Number);
    return new Date(a, m - 1, d).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  };

  form.addEventListener("submit", e => {
    e.preventDefault();
    error.textContent = "";
    const datos = Object.fromEntries(new FormData(form));
    const faltan = [];
    if (!datos.tutor?.trim()) faltan.push("nombre de la madre, padre o tutor");
    if (!datos.telefono?.trim()) faltan.push("teléfono");
    if (!$("#f-correo").checkValidity() || !datos.correo) faltan.push("correo válido");
    if (!datos.estudiante?.trim()) faltan.push("nombre del estudiante");
    if (!datos.nivel) faltan.push("nivel");
    if (!datos.grado) faltan.push("grado");
    if (!datos.fecha) faltan.push("fecha");
    if (!datos.hora) faltan.push("hora");
    if (faltan.length) { error.textContent = "Falta: " + faltan.join(", ") + "."; return; }
    const [a, m, d] = datos.fecha.split("-").map(Number);
    const dia = new Date(a, m - 1, d);
    if (dia.getDay() === 0) { error.textContent = "Los domingos no hay diagnóstico. Elige un día de lunes a sábado."; fecha.focus(); return; }
    if (datos.fecha < fecha.min) { error.textContent = "Elige una fecha a partir de mañana."; fecha.focus(); return; }
    if (!$("#f-aviso").checked) { error.textContent = "Para continuar, marca que leíste el aviso de privacidad."; return; }

    const texto = [
      "Hola, quiero agendar un examen diagnóstico en NOMA.",
      "",
      "Madre, padre o tutor: " + datos.tutor.trim(),
      "Teléfono: " + datos.telefono.trim(),
      "Correo: " + datos.correo.trim(),
      "Estudiante: " + datos.estudiante.trim(),
      datos.telefono_estudiante?.trim() ? "Teléfono del estudiante: " + datos.telefono_estudiante.trim() : null,
      "Cursa: " + datos.grado,
      "Fecha: " + fechaLarga(datos.fecha),
      "Hora: " + datos.hora
    ].filter(l => l !== null).join("\n");
    const url = wa(texto);
    const ventana = window.open(url, "_blank");
    if (ventana) ventana.opener = null; else location.href = url;
  });
})();
