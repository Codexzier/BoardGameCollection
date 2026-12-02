#include <algorithm>
#include <string>
#include <tuple>
#include <vector>

struct Mitarbeiter {
    std::string abteilung;
    std::string name;
    int alter;
};

void sortieren(std::vector<Mitarbeiter>& liste) {
    auto vergleich = [](const Mitarbeiter& x, const Mitarbeiter& y) {
        return std::tie(x.abteilung, x.name) < std::tie(y.abteilung, y.name);
    };
    std::stable_sort(liste.begin(), liste.end(), vergleich);
}
