// Kontostand öffentlich, keine Prüfung beim Abheben
class BankKonto {
public:
    double stand = 0;
    void einzahlen(double betrag) { stand += betrag; }
    bool abheben(double betrag) { stand -= betrag; return true; }
    double kontostand() const { return stand; }
};
