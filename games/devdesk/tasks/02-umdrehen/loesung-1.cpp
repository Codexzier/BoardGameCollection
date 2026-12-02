#include <algorithm>
#include <string>

std::string umdrehen(const std::string& text) {
    std::string ergebnis = text;
    std::reverse(ergebnis.begin(), ergebnis.end());
    return ergebnis;
}
