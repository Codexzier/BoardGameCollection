#include <algorithm>
#include <string>
#include <vector>

struct Mitarbeiter {
    std::string abteilung;
    std::string name;
    int alter;
};

// Sortiert nur nach Name – Abteilung wird ignoriert
void sortieren(std::vector<Mitarbeiter>& liste) {
    std::sort(liste.begin(), liste.end(), [](const Mitarbeiter& a, const Mitarbeiter& b) {
        return a.name < b.name;
    });
}
